# Startup

DirectSDK registers synchronously with an empty catalog. The extension factory starts no processes, sockets, timers, or web requests. The streaming API is registered independently of the catalog, so an empty catalog does not disable dispatch. The request transport remains lazy.

## Catalog initialization

- Cache-only refresh restores a previously verified snapshot from Pi’s model store. It runs no CLI probes or web requests.
- Restored entries are labeled `last verified snapshot`. A fresh offline install has no DirectSDK models.
- Interactive Pi starts live refresh after the editor is ready. DirectSDK uses this lifecycle, not an extension startup hook.
- Live refresh loads discovery modules asynchronously. It uses a supervised child for the Claude Code picker and asynchronous requests for public Anthropic documentation.
- Refresh has a 12-second deadline and honors Pi’s abort signal. Documents have a 2 MiB limit. At most four model pages load concurrently.
- Successful refresh persists verified metadata. Repeated refreshes reuse it for 15 minutes unless forced.
- Missing metadata excludes the affected model with a warning. A refresh failure reports the error, logs it with the failed stage and its causes, and keeps the last verified snapshot. The next refresh retries. Without a snapshot there is no pinned fallback.

On a fresh installation, start interactive Pi, open `/model`, and wait for DirectSDK catalog refresh. Only then select a DirectSDK model from the command line. `pi update --models` refreshes catalogs without loading extensions, so it does not initialize DirectSDK. A saved snapshot supports later offline and non-interactive invocations.

## Lazy loading

The stream wrapper imports `@earendil-works/pi-ai/compat`, which Pi resolves for extensions. It does not import the incompatible `@earendil-works/pi-ai/api/lazy` subpath. Discovery and transport modules stay outside the extension load path.

## Verification

`npm test` runs the transport against a scripted SDK runtime and needs no credentials. `npm run smoke` verifies a real tool round trip through the installed Claude Code, and a full Pi run verifies the same path through Pi. See [testing.md](testing.md).

Offline listing is not an interactive editor-readiness benchmark. The harness does not promise zero extension overhead. See [testing.md](testing.md).
