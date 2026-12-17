#![cfg(test)]

use super::*;
use soroban_sdk::{
    testutils::Address as _,
    token::{Client as TokenClient, StellarAssetClient},
    Env, String, Vec,
};

#[test]
fn test_escrow_and_atomic_waterfall_split() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(VelaEscrowContract, ());
    let client_api = VelaEscrowContractClient::new(&env, &contract_id);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin.clone());
    let token_addr = token_contract.address();
    let token_mint = StellarAssetClient::new(&env, &token_addr);
    let token_client = TokenClient::new(&env, &token_addr);

    let payer = Address::generate(&env);
    let arbitrator = Address::generate(&env);
    let lead = Address::generate(&env);
    let designer = Address::generate(&env);
    let reserve = Address::generate(&env);

    token_mint.mint(&payer, &10_000_000_000); // 1,000 XLM/USDC (7 decimals)

    let mut splits = Vec::new(&env);
    splits.push_back(SplitRecipient {
        recipient: lead.clone(),
        label: String::from_str(&env, "Lead Dev"),
        bps: 5_000, // 50%
    });
    splits.push_back(SplitRecipient {
        recipient: designer.clone(),
        label: String::from_str(&env, "UI Designer"),
        bps: 3_000, // 30%
    });
    splits.push_back(SplitRecipient {
        recipient: reserve.clone(),
        label: String::from_str(&env, "Tax & Reserve"),
        bps: 2_000, // 20%
    });

    let mut m_titles = Vec::new(&env);
    m_titles.push_back(String::from_str(&env, "Milestone 1: Prototype"));
    m_titles.push_back(String::from_str(&env, "Milestone 2: Launch"));

    let mut m_amounts = Vec::new(&env);
    m_amounts.push_back(4_000_000_000); // 400
    m_amounts.push_back(6_000_000_000); // 600

    let deal_id = client_api.create_deal(
        &payer,
        &arbitrator,
        &token_addr,
        &String::from_str(&env, "Global SaaS Sprint"),
        &splits,
        &m_titles,
        &m_amounts,
    );
    assert_eq!(deal_id, 1);

    let funded = client_api.fund_deal(&deal_id);
    assert_eq!(funded.status, DealStatus::Funded);
    assert_eq!(token_client.balance(&contract_id), 10_000_000_000);

    // Release Milestone 1 (400) -> splits atomically 200 / 120 / 80
    let after_m1 = client_api.release_milestone(&deal_id, &0);
    assert_eq!(after_m1.status, DealStatus::Funded);
    assert_eq!(token_client.balance(&lead), 2_000_000_000);
    assert_eq!(token_client.balance(&designer), 1_200_000_000);
    assert_eq!(token_client.balance(&reserve), 800_000_000);

    // Release Milestone 2 (600) -> completes deal, totals 500 / 300 / 200
    let after_m2 = client_api.release_milestone(&deal_id, &1);
    assert_eq!(after_m2.status, DealStatus::Completed);
    assert_eq!(token_client.balance(&lead), 5_000_000_000);
    assert_eq!(token_client.balance(&designer), 3_000_000_000);
    assert_eq!(token_client.balance(&reserve), 2_000_000_000);
    assert_eq!(token_client.balance(&contract_id), 0);

    let (deals, vol, total_splits) = client_api.get_stats();
    assert_eq!(deals, 1);
    assert_eq!(vol, 10_000_000_000);
    assert_eq!(total_splits, 6);
}

#[test]
fn test_dispute_and_arbitrator_refund() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register(VelaEscrowContract, ());
    let client_api = VelaEscrowContractClient::new(&env, &contract_id);

    let token_admin = Address::generate(&env);
    let token_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_addr = token_contract.address();
    let token_mint = StellarAssetClient::new(&env, &token_addr);
    let token_client = TokenClient::new(&env, &token_addr);

    let payer = Address::generate(&env);
    let arbitrator = Address::generate(&env);
    let agency = Address::generate(&env);
    token_mint.mint(&payer, &5_000_000_000);

    let mut splits = Vec::new(&env);
    splits.push_back(SplitRecipient {
        recipient: agency.clone(),
        label: String::from_str(&env, "Agency"),
        bps: 10_000,
    });
    let mut m_titles = Vec::new(&env);
    m_titles.push_back(String::from_str(&env, "Delivery"));
    let mut m_amounts = Vec::new(&env);
    m_amounts.push_back(5_000_000_000);

    let deal_id = client_api.create_deal(
        &payer,
        &arbitrator,
        &token_addr,
        &String::from_str(&env, "Disputed Export"),
        &splits,
        &m_titles,
        &m_amounts,
    );
    client_api.fund_deal(&deal_id);
    let disputed = client_api.raise_dispute(&deal_id, &payer);
    assert_eq!(disputed.status, DealStatus::Disputed);

    let resolved = client_api.resolve_dispute(&deal_id, &true);
    assert_eq!(resolved.status, DealStatus::Refunded);
    assert_eq!(token_client.balance(&payer), 5_000_000_000);
    assert_eq!(token_client.balance(&contract_id), 0);
}
