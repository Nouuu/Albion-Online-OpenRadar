# WS-level Photon fixtures

One JSON file per scenario, in one folder per handler (`router/` holds the
messages of the router itself, `mists/` the Mists entry and wisp ones). The
Vitest tests of `core/`, `data/`, `drawings/`, `handlers/` and `utils/` read
them.

## Schema

```json
{
  "scenario": "<file name>",
  "handler": "<handler key>",
  "messages": [
    { "kind": "event",    "parameters": { "252": 29, "0": 12345 } },
    { "kind": "request",  "parameters": { "253": 22, "1": [10.5, 20.5] } },
    { "kind": "response", "parameters": { "253": 2, "8": "0201" } }
  ]
}
```

- `kind` maps to `EventRouter.onEvent | onRequest | onResponse` dispatch.
- `parameters` keys are decimal strings to survive JSON; tests coerce keys to
  numeric before feeding the router / handler.
- Byte arrays have the shape the backend sends: `{"type": "Buffer", "data": [...]}`.
- `returnCode` is only for responses, and left out when it is 0.

`../loader.js` has what a test needs: `loadFixture(handler, scenario)` reads the
file, `normalizeParams(parameters)` turns the keys into numbers.

## Generation

Fixtures come from real captures, anonymized first with
`tools/anonymize-pcap`. `tools/photon-dump` extracts the scenarios listed in its
`scenarios.go`. The others were cut from a capture for one case and have no
scenario there, so that tool does not make them again.

A comment says where the data of a test comes from, on the first line of the
file or above the case: `pcap-derived` when it reads these files, `synthetic`
when it builds its own.
