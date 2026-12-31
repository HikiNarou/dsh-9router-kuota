# 9Router Kuota

See your remaining **Codex quota** beside the model picker in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The indicator stays visible when you hide the sidebar.

[**Download v1.2.0**](https://github.com/HikiNarou/dsh-9router-kuota/releases/download/v1.2.0/dsh-9router-kuota-1.2.0.tgz) · [Bahasa Indonesia](docs/README.id.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)

![Illustration of the DSH composer and 9Router detail panel showing example five-hour and weekly quotas](.github/assets/preview.svg)

*Illustration with sample values. The plugin interface is in Indonesian.*

## Install

Use a local [9Router](https://github.com/decolua/9router) instance on `127.0.0.1:20128` with at least one active Codex account.

1. Save the [release tarball](https://github.com/HikiNarou/dsh-9router-kuota/releases/tag/v1.2.0) somewhere permanent. Keep the `.tgz` intact.
2. In DSH, open **Plugins → Add plugin → Install a third-party plugin**. Paste the full path to the file, without quotes, then select **Install** and **Enable now** if prompted.
3. Open a workspace session. Select **9R** beside the model picker. If prompted, select **Hubungkan 9Router** and sign in with your **local 9Router dashboard password** in the dedicated field.

On Windows, use **Shift + right-click → Copy as path** in File Explorer. When upgrading, confirm that Plugins shows **1.2.0** after restarting DSH.

## Read the indicator

| In the panel | What it means |
| --- | --- |
| **5 jam** · **Mingguan** | Percent remaining in the five-hour and weekly windows. A dash means no current reading. |
| **Sisa Codex · 1/2** | First of two active accounts in 9Router priority order. The arrows select which account to inspect. Routing stays with 9Router. |
| **Segarkan** · **Jeda** | Refresh now or pause both views. The active monitor checks every five minutes. |
| **Token sesi DSH** | Input and output tokens for this session. Only 9Router supplies the account percentages. |

Open **Kuota** to compare the selected account with Quota Tracker, or **Usage** for request and token statistics. Reset times follow your device clock.

## Local access

The plugin sends the dashboard password through the DSH host to the local 9Router login endpoint when you choose **Masuk**. Use it only on a computer where you trust both applications. **Never paste credentials into a prompt, screenshot or issue.**

The plugin keeps its own dashboard session in memory. **Putuskan** removes it. The session expires after eight hours at most, with cleanup after 30 minutes of inactivity. Browser login is separate. SSO-only dashboards and custom ports are unsupported in this release.

## Development

Use Node.js 22.19+ and npm. The release includes its [third-party notices](lib/vendor/NOTICES.txt). No dependency install is required to run the tests or build.

```sh
node --test
node scripts/pack.mjs v1.2.0
```

The build puts the installable archive and `SHA256SUMS` in `dist/`. It ships the [Indonesian guide](docs/README.id.md) as the package README. The `private` field in `package.json` prevents accidental npm publication. Install from GitHub Releases.

**Test coverage** · DSH 0.4.0-rc.1 web profile on Linux, password login against 9Router 0.6.5, and simulated Codex quotas. Windows Desktop and live subscription readings remain unverified.

An independent plugin for DeepSeek Harness and 9Router.
