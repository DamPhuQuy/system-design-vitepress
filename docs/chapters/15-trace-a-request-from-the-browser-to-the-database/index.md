
<a id="sd-15"></a>

## 15. Trace a request from the browser to the database

Foundation review · [0.2](#sec-0-2) · [0.7](#sec-0-7) · [0.15](#sec-0-15)

[Contents](#contents) · [15.1](#sec-15-1) · [15.2](#sec-15-2) · [15.3](#sec-15-3) · [15.4](#sec-15-4) · [15.5](#sec-15-5) · [Formulas](#sd-25) · [Worked cases](#math-map)

At 23:55 a student writes, "I clicked Enroll and the spinner won't stop." Application CPU is at 31%, PostgreSQL has free memory, and Nginx returns mostly 200s. All three readings could be accurate even if nobody can enroll in one particular class. Who is affected? Where does the time go? What measurement would distinguish waiting for a lock from waiting for a connection?

**Monitoring** tracks selected signals over time and flags conditions that need attention. **Observability** is the ability to infer how a system behaves internally from the evidence it exposes. Often you can only narrow the possibilities. If you time the entire repository call, a pool wait and a slow query look alike. Record one more timestamp when the application obtains a connection, and you can tell them apart.
