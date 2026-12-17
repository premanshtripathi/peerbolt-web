# Security Policy

PeerBolt is engineered for untrusted and hostile local networks with mandatory end-to-end encryption (`Noise_XX` / `Noise_NNpsk0`), commit-before-reveal SAS verification, fail-closed OS keywrap, capability-scoped storage, and bounded parsing.

For the full threat model, adversary matrix, rate limiters, trust invariants, and residual risks, read **[`docs/SECURITY_MODEL.md`](docs/SECURITY_MODEL.md)**.

---

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

* **Primary (Preferred):** Use GitHub Private Vulnerability Reporting under **Security → Advisories → Report a vulnerability** on this repository.
* **Fallback Email:** `premanshtripathi@gmail.com` (subject prefix: `[PeerBolt Security]`).

Please include:
1. Affected PeerBolt version, operating system(s), and build channel (GitHub Release, Google Play, F-Droid, or source commit SHA).
2. Clear step-by-step reproduction instructions, packet capture/hex payload (`peerbolt inspect`), or a minimal proof of concept.
3. Expected security impact (e.g., authentication bypass, memory corruption, path traversal, decompression/OOM DoS, keywrap bypass).

### Response Commitments

* **Initial Acknowledgement:** Within **72 hours**.
* **Triage & Severity Assessment:** Within **7 days**.
* **Coordinated Disclosure:** We will coordinate a fix, regression test (or fuzz corpus entry), and security advisory before public disclosure, crediting reporters who wish to be acknowledged.

---

## Supported Versions

| Version / Branch | Security Support |
| :--- | :--- |
| Latest release tag & `main` | Supported (active fixes) |
| Older pre-release / dev builds | Not supported |

---

## Verifying Official Releases

Always verify downloaded release binaries against the published `SHA256SUMS.txt` file attached to each GitHub Release:

```bash
sha256sum -c SHA256SUMS.txt --ignore-missing
```

See [`docs/PRIVACY.md`](docs/PRIVACY.md) for privacy boundaries and compile-time packager kill switches.
