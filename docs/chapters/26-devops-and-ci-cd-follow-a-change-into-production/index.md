
<a id="ch-26"></a>

## 26. DevOps and CI/CD. Follow a change into production

[Contents](#contents) · [Role paths](#sec-24-4) · [Lab evidence](#ops-evidence) · [Formulas](#sd-25) · [Worked cases](#math-map)

- [26.1. Find where work waits and where responsibility changes](#sec-26-1)
- [26.2. Design checks around failures they can catch](#sec-26-2)
- [26.3. Lab. Catch a bad reporting release and undo it](#sec-26-3)
- [26.4. Turn the lab into a protected delivery path](#sec-26-4)
- [26.5. Choose who applies changes and who repairs drift](#sec-26-5)
- [26.6. Measure delivery without rewarding busywork](#sec-26-6)

At 09:00 the team merges a change to the enrollment report. At 09:12 every test passes. At 10:00 the registrar sees 104 students in a class with 100 seats. The release engineer can show a successful deployment. The database owner can show that the seat constraint still holds. Who can establish which program produced the report, stop distribution and correct reports already sent?

DevOps addresses the gap between those responsibilities. The people changing the service need feedback from its operation and the authority to fix it. Operators need a way to change unsafe software and deployment procedures. A team can share that work on one VPS. A platform team can provide common build, identity and observability services when several teams face the same problems. Someone still owns the correctness of the report.

Use [0.11–0.12](#sec-0-11) for Git, containers and infrastructure basics. This chapter takes one change through review, testing, promotion, failure and recovery. The lab needs Linux, Bash and Python 3.11 or later. You can run it without a cloud account.
