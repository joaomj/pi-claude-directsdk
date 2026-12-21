# Pi Claude DirectSDK (discontinued)

[![License](https://img.shields.io/github/license/joaomj/pi-claude-directsdk)](LICENSE)

**This project is no longer maintained.** Version 1.1.0 is the last release. I will not fix bugs, follow new Claude Code or Agent SDK versions, or answer issues.

## Why I stopped

On December 18, 2026, Anthropic published [Expanding our safeguards on AI research](https://www.anthropic.com/news/expanding-safeguards-ai-research). The post says that:

- Starting with the next Opus model, Claude will block work on LLM pretraining data, tokenizers, model architectures, optimizers, and scaling, at all model sizes, for every user by default. Anthropic expects to add more blocks later, possibly including reinforcement learning work.
- Since Claude Fable 5.2, Anthropic has changed how it trains its public models to slow how fast each new model gets better at LLM research. These changes are part of the model itself, and users cannot turn them off.
- Anthropic admits the blocks will catch legitimate research and some unrelated work.
- In June 2026, Anthropic shipped a safeguard that weakened Claude's answers without telling users.
- Anthropic's internal research models do not have these limits.

In short: one company has decided which kinds of research the public may do with its models, built that decision into the models themselves, and kept the full capability for its own researchers. That is gatekeeping. A private company should not decide who gets to study and build AI, and I do not trust a vendor that has already degraded its product in secret once to tell me exactly what it is degrading now.

This project made Claude easier to use from an open, model-agnostic agent. I do not want to put more of my time into making that company's product more useful.

## If you still use it

The code is MIT licensed. Fork it, change it, or republish it as you like.

Version 1.1.0 works against Claude Code 2.1.333 and `@anthropic-ai/claude-agent-sdk` 0.3.352. Newer Claude Code releases can break it at any time, and nobody will fix that here.

```sh
claude auth login
pi install npm:pi-claude-directsdk
```

The documentation describes the final state of the code:

- [Usage and configuration](docs/usage.md)
- [Architecture](docs/architecture.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Testing](docs/testing.md) and [startup](docs/startup.md)
- [Architecture decision](docs/adr/001-official-agent-sdk.md)

## Alternatives

Pi supports many model providers. If you want an agent whose model will not refuse your research field, use an open-weight model or a provider that does not restrict it.
