#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, Env, String,
    Vec,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VelaError {
    DealNotFound = 1,
    InvalidSplits = 2,
    InvalidMilestones = 3,
    InvalidStatus = 4,
    MilestoneNotFound = 5,
    MilestoneAlreadyPaid = 6,
    Unauthorized = 7,
    NoArbitratorSet = 8,
    DealDisputed = 9,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DealStatus {
    Unfunded = 0,
    Funded = 1,
    Completed = 2,
    Disputed = 3,
    Refunded = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SplitRecipient {
    pub recipient: Address,
    pub label: String,
    /// Basis points out of 10_000 (e.g., 5000 = 50.00%)
    pub bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Milestone {
    pub title: String,
    pub amount: i128,
    pub released: bool,
    pub released_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deal {
    pub id: u64,
    pub title: String,
    pub client: Address,
    pub arbitrator: Address,
    pub token: Address,
    pub total_amount: i128,
    pub released_amount: i128,
    pub status: DealStatus,
    pub created_at: u64,
    pub splits: Vec<SplitRecipient>,
    pub milestones: Vec<Milestone>,
}

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    NextDealId,
    Deal(u64),
    TotalVolume,
    TotalSplitsExecuted,
}

#[contract]
pub struct VelaEscrowContract;

#[contractimpl]
impl VelaEscrowContract {
    /// Create a new multi-milestone escrow deal with an atomic payout waterfall.
    /// Split basis points MUST sum to exactly 10,000 (100.00%).
    pub fn create_deal(
        env: Env,
        client: Address,
        arbitrator: Address,
        token: Address,
        title: String,
        splits: Vec<SplitRecipient>,
        milestone_titles: Vec<String>,
        milestone_amounts: Vec<i128>,
    ) -> Result<u64, VelaError> {
        client.require_auth();

        if splits.is_empty() || splits.len() > 8 {
            return Err(VelaError::InvalidSplits);
        }
        let mut total_bps: u32 = 0;
        for s in splits.iter() {
            if s.bps == 0 {
                return Err(VelaError::InvalidSplits);
            }
            total_bps = total_bps.saturating_add(s.bps);
        }
        if total_bps != 10_000 {
            return Err(VelaError::InvalidSplits);
        }

        if milestone_titles.is_empty()
            || milestone_titles.len() != milestone_amounts.len()
            || milestone_titles.len() > 8
        {
            return Err(VelaError::InvalidMilestones);
        }

        let mut milestones: Vec<Milestone> = Vec::new(&env);
        let mut total_amount: i128 = 0;
        for i in 0..milestone_titles.len() {
            let amt = milestone_amounts.get(i).unwrap();
            if amt <= 0 {
                return Err(VelaError::InvalidMilestones);
            }
            total_amount += amt;
            milestones.push_back(Milestone {
                title: milestone_titles.get(i).unwrap(),
                amount: amt,
                released: false,
                released_at: 0,
            });
        }

        let next_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextDealId)
            .unwrap_or(1);

        let deal = Deal {
            id: next_id,
            title,
            client: client.clone(),
            arbitrator,
            token,
            total_amount,
            released_amount: 0,
            status: DealStatus::Unfunded,
            created_at: env.ledger().timestamp(),
            splits,
            milestones,
        };

        env.storage().persistent().set(&DataKey::Deal(next_id), &deal);
        env.storage()
            .instance()
            .set(&DataKey::NextDealId, &(next_id + 1));

        env.events()
            .publish((symbol_short!("create"), client), (next_id, total_amount));

        Ok(next_id)
    }

    /// Client locks the full escrow amount into the Soroban contract vault.
    pub fn fund_deal(env: Env, deal_id: u64) -> Result<Deal, VelaError> {
        let mut deal: Deal = env
            .storage()
            .persistent()
            .get(&DataKey::Deal(deal_id))
            .ok_or(VelaError::DealNotFound)?;

        if deal.status != DealStatus::Unfunded {
            return Err(VelaError::InvalidStatus);
        }

        deal.client.require_auth();

        let token_client = token::Client::new(&env, &deal.token);
        token_client.transfer(
            &deal.client,
            &env.current_contract_address(),
            &deal.total_amount,
        );

        deal.status = DealStatus::Funded;
        env.storage().persistent().set(&DataKey::Deal(deal_id), &deal);

        let prev_vol: i128 = env
            .storage()
            .instance()
            .get(&DataKey::TotalVolume)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalVolume, &(prev_vol + deal.total_amount));

        env.events()
            .publish((symbol_short!("funded"), deal.client.clone()), (deal_id, deal.total_amount));

        Ok(deal)
    }

    /// Client approves a milestone -> Soroban ATOMICALLY splits & transfers funds
    /// to every waterfall recipient in a single ledger transaction.
    pub fn release_milestone(
        env: Env,
        deal_id: u64,
        milestone_index: u32,
    ) -> Result<Deal, VelaError> {
        let mut deal: Deal = env
            .storage()
            .persistent()
            .get(&DataKey::Deal(deal_id))
            .ok_or(VelaError::DealNotFound)?;

        if deal.status == DealStatus::Disputed {
            return Err(VelaError::DealDisputed);
        }
        if deal.status != DealStatus::Funded {
            return Err(VelaError::InvalidStatus);
        }

        deal.client.require_auth();

        let mut milestone = deal
            .milestones
            .get(milestone_index)
            .ok_or(VelaError::MilestoneNotFound)?;
        if milestone.released {
            return Err(VelaError::MilestoneAlreadyPaid);
        }

        let token_client = token::Client::new(&env, &deal.token);
        let contract_addr = env.current_contract_address();
        let amount = milestone.amount;
        let split_count = deal.splits.len();
        let mut distributed: i128 = 0;

        for i in 0..split_count {
            let s = deal.splits.get(i).unwrap();
            let share = if i == split_count - 1 {
                // Last recipient receives any remainder stroops so 100% is conserved
                amount - distributed
            } else {
                (amount * (s.bps as i128)) / 10_000
            };
            if share > 0 {
                token_client.transfer(&contract_addr, &s.recipient, &share);
                distributed += share;
            }
        }

        milestone.released = true;
        milestone.released_at = env.ledger().timestamp();
        deal.milestones.set(milestone_index, milestone);
        deal.released_amount += amount;

        let all_paid = deal.milestones.iter().all(|m| m.released);
        if all_paid {
            deal.status = DealStatus::Completed;
        }

        env.storage().persistent().set(&DataKey::Deal(deal_id), &deal);

        let prev_splits: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalSplitsExecuted)
            .unwrap_or(0);
        env.storage().instance().set(
            &DataKey::TotalSplitsExecuted,
            &(prev_splits + (split_count as u64)),
        );

        env.events().publish(
            (symbol_short!("release"), deal_id),
            (milestone_index, amount, split_count),
        );

        Ok(deal)
    }

    /// Either client or any split recipient can freeze remaining escrow funds in a dispute.
    pub fn raise_dispute(env: Env, deal_id: u64, caller: Address) -> Result<Deal, VelaError> {
        caller.require_auth();

        let mut deal: Deal = env
            .storage()
            .persistent()
            .get(&DataKey::Deal(deal_id))
            .ok_or(VelaError::DealNotFound)?;

        if deal.status != DealStatus::Funded {
            return Err(VelaError::InvalidStatus);
        }

        let is_party =
            caller == deal.client || deal.splits.iter().any(|s| s.recipient == caller);
        if !is_party {
            return Err(VelaError::Unauthorized);
        }

        deal.status = DealStatus::Disputed;
        env.storage().persistent().set(&DataKey::Deal(deal_id), &deal);

        env.events()
            .publish((symbol_short!("dispute"), deal_id), caller);

        Ok(deal)
    }

    /// Designated arbitrator resolves a dispute: either refund remaining funds to client
    /// or release remaining balance atomically across the split waterfall.
    pub fn resolve_dispute(
        env: Env,
        deal_id: u64,
        refund_client: bool,
    ) -> Result<Deal, VelaError> {
        let mut deal: Deal = env
            .storage()
            .persistent()
            .get(&DataKey::Deal(deal_id))
            .ok_or(VelaError::DealNotFound)?;

        if deal.status != DealStatus::Disputed {
            return Err(VelaError::InvalidStatus);
        }

        deal.arbitrator.require_auth();

        let remaining = deal.total_amount - deal.released_amount;
        let token_client = token::Client::new(&env, &deal.token);
        let contract_addr = env.current_contract_address();

        if remaining > 0 {
            if refund_client {
                token_client.transfer(&contract_addr, &deal.client, &remaining);
                deal.status = DealStatus::Refunded;
            } else {
                let split_count = deal.splits.len();
                let mut distributed: i128 = 0;
                for i in 0..split_count {
                    let s = deal.splits.get(i).unwrap();
                    let share = if i == split_count - 1 {
                        remaining - distributed
                    } else {
                        (remaining * (s.bps as i128)) / 10_000
                    };
                    if share > 0 {
                        token_client.transfer(&contract_addr, &s.recipient, &share);
                        distributed += share;
                    }
                }
                deal.released_amount += remaining;
                deal.status = DealStatus::Completed;
            }
        } else {
            deal.status = DealStatus::Completed;
        }

        env.storage().persistent().set(&DataKey::Deal(deal_id), &deal);
        env.events()
            .publish((symbol_short!("resolve"), deal_id), refund_client);

        Ok(deal)
    }

    pub fn get_deal(env: Env, deal_id: u64) -> Result<Deal, VelaError> {
        env.storage()
            .persistent()
            .get(&DataKey::Deal(deal_id))
            .ok_or(VelaError::DealNotFound)
    }

    pub fn get_stats(env: Env) -> (u64, i128, u64) {
        let next_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextDealId)
            .unwrap_or(1);
        let volume: i128 = env
            .storage()
            .instance()
            .get(&DataKey::TotalVolume)
            .unwrap_or(0);
        let splits: u64 = env
            .storage()
            .instance()
            .get(&DataKey::TotalSplitsExecuted)
            .unwrap_or(0);
        (next_id.saturating_sub(1), volume, splits)
    }
}

#[cfg(test)]
mod test;
