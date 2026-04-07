# Changelog

All notable changes to vaultree will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] — 2026-04-07

### Added
- Initial release
- AES-256-GCM encryption with PBKDF2-SHA512 key derivation (600,000 iterations)
- Multiple vault support (create, unlock, lock, switch)
- Full secret CRUD: set, get, delete, list
- Tag system for organizing secrets
- TTL (time-to-live) expiry support (e.g. 7d, 24h, 30m)
- `.env` format export for Docker / CI/CD integration
- Secure clipboard copy with auto-clear (30s)
- Random secret generation (`--generate <length>`)
- Master password rotation (`rotate` command)
- Audit log with timestamp, action, vault, secret key, user
- Cross-platform: Linux and macOS
- MIT License
