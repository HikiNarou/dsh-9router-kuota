# 9Router Kuota

Check quota, balances and reset times for **any active 9Router connection** beside the model picker in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Choose a Codex, Claude Code, Kimi AI, Qwen or custom account in either the composer or sidebar. Your selection only changes the monitor, not how 9Router routes requests.

[**Download v1.3.0**](https://github.com/HikiNarou/dsh-9router-kuota/releases/tag/v1.3.0) · [Bahasa Indonesia](docs/README.id.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

![Illustration of the DSH composer and 9Router detail panel showing example five-hour and weekly quotas](.github/assets/preview.svg)

*Illustration with sample values. The plugin interface is in Indonesian.*

## Install

Use DSH 0.4.0-rc.1 and [9Router](https://github.com/decolua/9router) on `127.0.0.1:20128` with at least one active connection. Choose **one** installation method:

- **Desktop, any supported OS:** keep the [npm package](https://github.com/HikiNarou/dsh-9router-kuota/releases/download/v1.3.0/dsh-9router-kuota-1.3.0.tgz) intact in a permanent folder. In **Plugins → Add plugin → Install a third-party plugin**, paste the full path without quotes, select **Install**, then **Enable now** if prompted.
- **Windows x64:** open DSH Desktop once to create your profile, close it and run the [unsigned installer](https://github.com/HikiNarou/dsh-9router-kuota/releases/download/v1.3.0/dsh-9router-kuota-1.3.0-windows-amd64.exe) as your regular user. It registers the same package with the bundled Desktop CLI. Use the `.tgz` instead if your system requires signed executables.
- **DSH Web:** run `dsh plugin --profile web add "/absolute/path/to/dsh-9router-kuota-1.3.0.tgz" --ignore-scripts` using the Web CLI. Installing a module with npm alone does not register a DSH plugin.

The [full project ZIP](https://github.com/HikiNarou/dsh-9router-kuota/releases/download/v1.3.0/dsh-9router-kuota-1.3.0.zip) contains the sources, tests and both installers under `dist/`. Verify downloaded files against [SHA256SUMS](https://github.com/HikiNarou/dsh-9router-kuota/releases/download/v1.3.0/SHA256SUMS).

Restart DSH and confirm **1.3.0** is enabled in Plugins. Open a workspace session and select **9R** beside the model picker. If prompted, select **Hubungkan 9Router** and enter your **local 9Router dashboard password** in the dedicated field.

## Read the indicator

| In the panel | What it means |
| --- | --- |
| **Sisa kuota · 1/2** | First of two active accounts in priority order. Use the list or arrows to switch. The code beside a masked email distinguishes accounts in the current view. |
| **5 jam** · **Mingguan** | Percent remaining in the five-hour and weekly windows. Open the panel for all reported limits, including model-specific windows, balances and local reset times. |
| **Pemakaian 9Router hari ini** | Today's requests and tokens for this connection when no quota is available. The plugin never infers a remaining percentage from token usage. |
| **Segarkan** · **Jeda** | Refresh now or pause both views. The active monitor checks every five minutes. |
| **Token sesi DSH** | Input and output tokens for this session. Only 9Router supplies the account percentages. |

## Reset quota

9Router 0.6.5 exposes manual resets only for eligible **Codex** (OAuth or access token) and **Claude Code** (OAuth) accounts. Check the selected account, then choose **Reset**. **Batal** cancels; **Gunakan 1 kredit** can spend one non-refundable credit. The plugin rechecks eligibility before submitting and never retries a reset automatically. If the result is unclear, open **Kuota** to verify the credit balance before retrying.

For all providers the monitor refreshes after a reported reset time. **Segarkan** only fetches new readings; it cannot reset a limit or change the provider's schedule.

## Local access

The plugin sends the dashboard password through the DSH host to the local 9Router login endpoint when you choose **Masuk**. Use it only on a computer where you trust both applications. **Never paste credentials into a prompt, screenshot or issue.**

The plugin keeps its own dashboard session in memory. **Putuskan** removes it. The session expires after eight hours at most, with cleanup after 30 minutes of inactivity. Browser login is separate. SSO-only dashboards and custom ports are unsupported in this release.

## Development

Use Node.js 22.19+ and npm. No npm dependency install is required. The release includes [third-party notices](lib/vendor/NOTICES.txt).

```sh
npm test
node scripts/pack.mjs v1.3.0  # npm package and checksum only
npm run build                # tests, npm package, Windows installer, ZIP and SHA256SUMS
```

The full build needs Go and either Windows `tar.exe` (bsdtar) or `zip` on Linux. Artifacts go to `dist/`. The npm package ships the [Indonesian guide](docs/README.id.md) as its README. Releases are distributed on GitHub, not published to the npm registry.

Tests use a temporary loopback server and simulated provider data. They cover login isolation, account selection, quota formats, refresh timing and credit redemption without spending any real credits.

An independent plugin for DeepSeek Harness and 9Router.
