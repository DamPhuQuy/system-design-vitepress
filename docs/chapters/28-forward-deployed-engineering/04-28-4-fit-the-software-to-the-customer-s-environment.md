
<a id="sec-28-4"></a>

### 28.4. Fit the software to the customer’s environment

Inventory the actual destination before choosing infrastructure. Ask for an approved test identity, a sample with known expected contents, a network diagram, software versions, supported maintenance windows and a way to observe errors. Verify the assumptions from the workload’s network and identity. A successful request from your laptop tests a different path.

| Placement | Why a customer might choose it | Prove before launch |
|---|---|---|
| Vendor-hosted service | Fast upgrades and shared operations | Allowed data fields, tenancy isolation, identity federation, export, deletion, region and support access |
| Customer cloud account or private network | Customer controls keys, routing and audit | Who patches which layer, workload identity, private DNS, outbound policy, logs and emergency access |
| Local connector with approved outbound calls | Source is reachable only from inside | Payload minimization, destination allowlist, bounded buffering, behavior when disconnected and duplicate recovery |
| Disconnected installation | No live external dependency permitted | Offline artifact verification, mirrored dependencies, local licensing where applicable, clock handling, patch transfer and reversible upgrades |

The university already runs a ticket service and PostgreSQL. Raw descriptions must stay inside its network. Inbound vendor access is prohibited. The first pilot runs one small application beside the source, with a read-only importer and a local routing table. Existing staff identities sign in. The clerk confirms changes in the original ticket system. A direct link opens the authoritative screen and rechecks access there. This avoids granting write credentials while testing whether better intake helps.

```mermaid
flowchart TD
  S[Ticket authority] -->|Versioned snapshots| I[Local importer]
  I --> P[(Minimal local view)]
  P --> U[Suggestion screen]
  R[Approved routing rules] --> U
  C[Clerk] --> U
  C -->|Confirm in source| S
  S -->|Acceptance history| A[Local evaluation]
  U -->|Exposure and overrides| A
  A -->|Approved aggregate only| V[Review with customer]
```

All boxes except the final joint review stay under customer control in this example. A network boundary alone grants no access. Authenticate the caller, check permission for the specific ticket and action, restrict service identities and record decisions. Review [NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final) for the trust assumptions behind resource-level authorization.

Separate three kinds of state.

- **Customer facts.** The source owns assignment, eligibility facts, deletion and current permissions. The local view may lag. If current access cannot be established, withhold protected content and direct the clerk to the approved source path.
- **Product configuration.** Store department routing rules, field mappings and policy versions separately from code. Validate on load. A rule change can affect outcomes as much as a binary release. Record both versions.
- **Operational evidence.** Keep minimal case references inside the customer boundary with access controls, retention limits and an approved deletion procedure. Treat pseudonymous identifiers as potentially linkable. A tiny department’s aggregate may still identify an individual. Review small groups before export.

If the source itself is down, opening the original queue may also fail. Agree on a distinct outage path with its owner. For example, suspend new assignments, display the known outage, preserve already accepted work and use the customer’s existing intake contingency. Exercise both outages separately.
