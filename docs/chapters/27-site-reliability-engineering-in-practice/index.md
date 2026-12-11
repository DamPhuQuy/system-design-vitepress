
<a id="ch-27"></a>

## 27. Site reliability engineering in practice

For an incident where traffic has recovered but records may still be wrong, work through [selective repair](#sec-13-9).

[Contents](#contents) · [Role paths](#sec-24-4) · [Lab evidence](#ops-evidence) · [Formulas](#sd-25) · [Worked cases](#math-map)

- [27.1. Decide who operates the service](#sec-27-1)
- [27.2. Review production readiness with evidence](#sec-27-2)
- [27.3. Turn an error budget into a release decision](#sec-27-3)
- [27.4. Forecast capacity through loss and recovery](#sec-27-4)
- [27.5. Measure toil and protect engineering time](#sec-27-5)
- [27.6. Design an on-call rotation people can sustain](#sec-27-6)
- [27.7. Command an incident and communicate uncertainty](#sec-27-7)
- [27.8. Learn from incidents and rehearse recovery](#sec-27-8)
- [27.9. Run a reliability review and defend the next investment](#sec-27-9)

At 08:40 the exam office asks whether it can open registration to another campus at 09:00. Yesterday’s dashboard was green. Overnight, a restore drill took twice as long as promised. One engineer knows how to recover the signing keys. Today that engineer is away.

What would you allow at 09:00? Who can stop the launch? What engineering work would make the same decision easier next month?

Site reliability engineering (SRE) applies software and systems engineering to the operation of a service. An SRE needs enough context to make a decision under uncertainty and enough engineering time to change what happens during the next failure. A small backend team can practice this without a separate SRE department.

Use [Chapter 18](#sd-18) to define indicators and burn alerts, [Chapter 13](#sd-13) to reason about failure and [Chapter 21](#sd-21) to design controlled tests. Here you will run the service across a launch, an incident and a planning cycle. The example targets, times, staffing and policies are local teaching assumptions. Adapt them to actual user harm, obligations and coverage.
