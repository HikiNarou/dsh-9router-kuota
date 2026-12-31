### Monitor all active 9Router connections

Open **9R** in the composer or **9Router → Cek sisa** in the sidebar. Select an account to inspect its quota windows, balance and reset times. Codex, Claude Code, Kimi AI, Qwen and custom connections share one selector. If the provider does not report remaining quota, the panel shows per-account daily usage when available. Selecting an account does not affect routing.

**Manual reset:** 9Router 0.6.5 supports eligible Codex and Claude Code accounts only. **Reset → Gunakan 1 kredit** can spend one credit. Verify the account before confirming. Other providers keep their own reset schedules. **Segarkan** only refreshes the reading.

### Install or upgrade

- **Plugin package:** keep `dsh-9router-kuota-1.3.0.tgz` intact. In **Plugins → Add plugin → Install a third-party plugin**, paste its absolute path and install.
- **Windows x64 alternative:** close DSH Desktop and run `dsh-9router-kuota-1.3.0-windows-amd64.exe` as a regular user. This unsigned installer registers the same package via the bundled CLI.
- **Complete project:** use `dsh-9router-kuota-1.3.0.zip` for source, tests and both packages. GitHub's automatic source archives do not include built artifacts.

Use `SHA256SUMS` to verify your download. Reopen DSH and confirm **1.3.0** is enabled. Enter the local dashboard password only in **9R → Hubungkan 9Router → Masuk** when prompted.

[Panduan bahasa Indonesia](https://github.com/HikiNarou/dsh-9router-kuota/blob/v1.3.0/docs/README.id.md) · [Source](https://github.com/HikiNarou/dsh-9router-kuota/tree/v1.3.0)

### Compatibility

- Targets DSH 0.4.0-rc.1 with 9Router on 127.0.0.1 port 20128.
- Quota and reset tests use simulated accounts. No live subscription credit was spent.
