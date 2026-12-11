
<a id="sec-0-1"></a>

### 0.1. From values in code to bytes on the wire

[Part 0](#sd-0) · [Contents](#contents)

A function call can pass a reference to an object in the same process. Another process cannot use that reference as a booking. Both sides need rules for encoding the value, finding its end and interpreting it. Those rules form part of a protocol.

#### Start with a contract small enough to test

Suppose `reserve(course, student, key)` returns a booking ID or a reason for rejection. Write down what the function may assume and what it must leave true.

| Kind | Example | Test that could catch a mistake |
|---|---|---|
| Precondition | The caller has a verified identity and a valid course ID | Submit a malformed ID before any write |
| Postcondition | A success names a committed booking for that student | Read it through a fresh connection |
| Invariant | At most one active owner per seat in that class | Race two different students for the last seat |
| Side effect | The service records a request to send a confirmation | Stop the sender and inspect pending work |
| Unknown outcome | A reply can disappear after commit | Drop it, retry the same intent and count records |

Separate the pure decision from the effect where practical. A function can calculate a price from a price list and quantity. Writing an invoice changes what future calls see. Retrying the calculation with identical inputs is easy. Retrying the write requires a way to recognize the original intent. A check in application memory can become stale before the write. Put the final check where competing writes meet.

#### Measure encoded bytes

A bit has two values. Eight bits form a byte. An unsigned field of $b$ bits can encode $2^b$ patterns, from zero to $2^b-1$. A signed two’s complement field spans $-2^{b-1}$ through $2^{b-1}-1$. At 2,000 allocated IDs/s, a positive signed 32-bit counter starting at one runs out in about 12.43 days. Gaps and batch allocation can shorten that time. Pick the type across the whole path, including client libraries and exports.

Text adds a second distinction. Unicode assigns code points. UTF-8 encodes each scalar value in one to four bytes. One visible character can contain several code points. Run this in Python.

```python
import json, unicodedata
a = "é"
b = "e\u0301"
for value in (a, b):
    wire = json.dumps({"name": value}, ensure_ascii=False,
                      separators=(",", ":")).encode("utf-8")
    print(len(value), len(value.encode()), len(wire))
print(a == b, a == unicodedata.normalize("NFC", b))
```

The two rows are `1 2 13` and `2 3 14`. Equality changes from false to true after normalization. Decide what equivalence means for user names before building a unique index. Preserve opaque tokens and signed bytes exactly as their protocol requires. Enforce input limits on bytes as well as any visible length rule. Escaping, headers, compression and framing change the size again.

For a binary length prefix, both peers must agree on field width and byte order. The two bytes `01 00` mean 256 in big-endian order and 1 in little-endian order. A length tells the receiver how many bytes to collect. Set a maximum before allocating memory and handle short reads. TCP can split a prefix across reads.

#### What a schema must say

A schema names fields and types. A useful contract also defines valid ranges, units, missing values and compatibility. Consider an update to a profile. An omitted `nickname` might mean “keep it,” an explicit `null` might mean “clear it,” and `""` might be invalid. If a decoder maps all three to the same default, validation runs too late. Test all three through the actual decoder.

- **Numbers.** Binary floating point approximates many decimal fractions. Use integer minor units with a currency and its scale, or an exact decimal type with an explicit rounding rule for money. Splitting 100 cents three ways needs a rule for the remaining cent. Check the parts sum to 100.
- **Identifiers.** Many JSON consumers use binary64 numbers. Adjacent integers above $2^{53}-1$ may collapse. Send large opaque IDs as strings when clients cannot preserve them. Test a round trip with `9007199254740993`.
- **Time.** Store an instant for a completed event. Keep the local date, named time zone and scheduling rule when users ask for a recurring local time. A fixed offset cannot predict future clock changes. Define what to do with repeated or skipped local times. Use half-open intervals $[a,b)$ so adjacent reports count a boundary event once.
- **Evolution.** An older reader may reject an unfamiliar enum. Decide how it handles new values before deploying the writer. Test a saved old message with the new reader and a new message with the old reader. A field called `duration` invites a thousandfold mistake. Put the unit in the contract.

See [JSON interoperability, RFC 8259 sections 4–8](https://www.rfc-editor.org/rfc/rfc8259), [Unicode normalization](https://www.unicode.org/reports/tr15/) and [Internet timestamps, RFC 3339](https://www.rfc-editor.org/rfc/rfc3339). Duplicate JSON member names produce inconsistent behavior across parsers. Reject ambiguous input when two components must agree on its meaning.

#### Choose a structure by the operation

Big O describes how a bound grows with input size. Constants, memory layout and I/O determine the actual time. Doubling $n$ roughly doubles a linear scan. A quadratic pairwise comparison takes roughly four times the work. A balanced binary search adds roughly one comparison. An amortized bound spreads occasional expensive operations over a sequence. An expected bound depends on a model of the inputs or algorithm.

| Repeated question | Useful structure | Cost and limitation |
|---|---|---|
| What is item number $i$? | Contiguous array | Constant indexing. Inserting near the front can move $O(n)$ elements |
| Have I seen this key? | Hash set or map | Expected constant lookup with suitable hashing and load. Collisions and resizing cost time |
| Which keys fall between two dates? | Sorted array or ordered tree | Binary search finds a boundary in $O(\log n)$. Reading $k$ outputs still costs at least $k$ visits |
| Which deadline comes next? | Binary min-heap | Constant peek, logarithmic insert and removal of the minimum. The whole array need not be sorted |
| Who arrived first? | Deque used as FIFO | Efficient operations at the ends. A slow first job can delay urgent work |
| What depends on this service? | Graph with adjacency lists | A traversal with a visited set takes $O(V+E)$ across vertices and edges |

A database tree packs many keys into a page. High fan-out reduces page visits. A hash table in the application can be faster for one lookup, but every copy consumes memory and can go stale. Ask where the data lives and how often it changes.

**Work it out.** A page shows 50 papers with author names. The handler fetches papers once, then fetches an author inside the loop. Each lookup uses an index. Why might the page still take 200 ms?

At 4 ms per sequential round trip, 51 calls already cost about 204 ms. Collect distinct author IDs in a set, fetch them in one batch and map results back to the original order. Two calls now cost about 8 ms in round trips under the same assumption. Account for missing authors, permissions, query execution and transfer size. A join may do the job in one call. Measure rows and bytes because a join across two collections can multiply them. This is the N+1 query problem.

**Space exercise.** A million entries with 16 bytes of key and 64 bytes of value need at least 80 MB of payload. A measured 140 MB process increase implies about 60 additional bytes per entry on average in that run. Do not assume all 60 belong to the map. Allocator slack and other live objects also count. Repeat at two sizes and estimate the slope $\Delta\text{bytes}/\Delta\text{entries}$.

Study [MIT 6.006](https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-fall-2011/) for the proofs. For this book, practice predicting which resource grows and which measurement would expose it.
