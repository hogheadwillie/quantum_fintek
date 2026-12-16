# Research and security workspaces

These features extend the QuantumFintek research GUI without connecting the trading simulator to a broker.

## Security prerequisite — required before deployment

The legacy unauthenticated `POST /auth/token` endpoint accepted caller-supplied roles and subjects. It now returns HTTP 410. Platform-admin login privileges are granted only to existing user UUIDs explicitly approved via the operator's `PLATFORM_ADMIN_IDS` setting; token claims alone are insufficient. **Treat previously issued tokens as untrusted:** before deploying the upgrade, replace the JWT signing key and remove all old verification keys from every replica, invalidate existing refresh sessions in Redis, and require everyone to reauthenticate. Merely rotating while retaining old verification keys is insufficient. Review historical access and audit records. Use TLS and a trusted identity provisioning process; never preapprove an unverified email address. This is not a full identity-system overhaul.

## Post-quantum key vault

1. Register a user normally, verify the account identity via your operator process, and configure their existing UUID in `PLATFORM_ADMIN_IDS` (comma-separated).
2. Generate a separate Fernet wrapping key using `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` in a trusted environment. Put the result in a secret manager as `PQ_WRAPPING_KEY`; never commit it. All replicas must use the same key.
3. Apply migrations (Alembic revision 0005) and restart; sign in again. Open **Post-quantum keys**.
4. Generate ML-KEM-768 or ML-KEM-1024, export only the base64 public key, verify via a fresh encapsulation/decapsulation round trip, or revoke. Creation, verification and revocation produce audit records. Creation and revocation commit the key change and audit event together.
5. Revocation removes the current wrapped private-key field, not historical backups. Do not lose or replace the wrapping key without a migration plan; an invalid key disables the vault. Backups and access controls need independent protection.

ML-KEM uses the pqcrypto library, not a homemade algorithm. See [NIST FIPS 203](https://csrc.nist.gov/pubs/fips/203/final). This is a software KEM vault, not a FIPS-validated module, QKD, an HSM, a TLS upgrade, or post-quantum JWT signing. There is no general-purpose decapsulation endpoint; the vault performs internal self-tests only. Production KMS/HSM integration, key wrapping rotation, recovery testing, session hardening and external immutable audit storage remain deployment requirements.

## Strategy workstation and dashboard

- Run fixed weights or lagged top-asset momentum against an equal-weight benchmark.
- Input a seeded synthetic sample or decimal daily-return rows in CSV, without a header. Use aligned data with no missing rows, consistent dates, and corporate-action adjustment; the app cannot verify these attributes.
- Set initial capital, initial allocation, rebalance frequency, momentum lookback, one-way turnover cost and VaR confidence. Initial purchase costs are included; turnover is half the absolute weight change on rebalances. The momentum signal uses only data prior to the trading day. No slippage, taxes, borrowing, market impact or execution simulation beyond the stated turnover cost. Annualization assumes 252 periods and Sharpe uses zero risk-free rate.
- The overview dashboard accepts allocation presets and risk confidence; the same weighted synthetic returns feed risk and backtest. Configurations are session page state, not persisted account preferences.

## External market snapshots

Set `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`, and `ALPACA_FEED` (iex, sip, or delayed_sip) **on the server**. Use authorized read-only credentials and verify the feed entitlement, redistribution license, and permitted use with the provider. Endpoint: [Alpaca multiple snapshots](https://docs.alpaca.markets/us/reference/stocksnapshots-1). The stock watchlist polls snapshots every 15 seconds or on demand, not exchange tick-by-tick streaming. It shows feed and quote timestamps, identifies missing quotes and reports provider errors; it never substitutes simulated prices. Data may be stale outside market hours, delayed or limited by the subscription. No quote is used for existing simulated orders.

Docker Compose reads the optional settings from the environment. The Helm deployment reads optional wrapping/provider keys from the existing `quantum-fintek-api-secret` and non-secret settings from `api.env`; provision them out of band. Coordinate the database migration before scaling replicas; migration startup concurrency, pre-existing JWT configuration and infrastructure readiness are not addressed by this feature.

## Security operations

The platform-admin console filters and paginates existing audit events, checks JWT metadata and vault configuration, and optionally polls every 30 seconds. It is not a SIEM, intrusion-detection system, tamper-evident event store or compliance certification. Some existing audit paths are best-effort; key changes use transactional audit inserts.

## Verification

```sh
pip install -r apps/api/requirements.txt -e packages/quant-core -e packages/ai-intel -e packages/security -e packages/zos-bridge
pip install pytest pytest-asyncio fakeredis aiosqlite
pytest -q tests/test_research_workspaces.py tests/test_api_smoke.py
cd apps/web
npm install
npm test
npx tsc --noEmit
npm run build
```
