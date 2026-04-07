# Vaultree — Config Schema

## Vault File Format (`.vault`)

Binary file on disk. Structure (all fields little-endian unless noted):

| Offset | Length | Field          | Description                          |
|--------|--------|----------------|--------------------------------------|
| 0      | 32     | salt           | PBKDF2 salt (random per vault)       |
| 32     | 12     | iv             | AES-GCM IV (random per write)        |
| 32+N   | N      | ciphertext    | AES-256-GCM encrypted JSON payload   |
| end-16 | 16     | authTag        | GCM authentication tag                |

### Payload JSON Schema

```json
{
  "version": 1,
  "entries": [
    {
      "key":     "string  — unique secret identifier",
      "value":   "string  — secret payload",
      "tags":    ["string"],
      "note":    "string  — optional description",
      "created": "ISO8601 timestamp",
      "updated": "ISO8601 timestamp",
      "ttl":     "ISO8601 timestamp | null"
    }
  ]
}
```

## Audit Log Format

Line-delimited JSON (`~/.config/vaultree/audit.log`):

```json
{
  "ts":     "ISO8601 timestamp",
  "action": "CREATE|UNLOCK|LOCK|SET|GET|DELETE",
  "vault":  "vault name",
  "secret": "key name or null",
  "pid":    12345,
  "user":   "username"
}
```

## Environment Variables

| Variable              | Default                        | Description              |
|-----------------------|--------------------------------|--------------------------|
| `VAULTTREE_VAULT_DIR` | `~/.config/vaultree/vault`     | Vault file storage dir  |
| `VAULTTREE_CONFIG_DIR`| `~/.config/vaultree`           | Config + audit log dir   |
| `VAULTTREE_AUDIT`     | `true`                         | Enable audit logging     |
| `VAULTTREE_CLIP_TTL`  | `30`                           | Clipboard clear seconds  |
