# OpenAI plugin package

Files for submitting the connector to the ChatGPT plugin directory
(https://platform.openai.com/plugins). Build the upload ZIP with:

```bash
./scripts/build-openai-plugin.sh
```

Before submitting, add `demo_recording_url` (a reviewer-accessible demo video) under
`extensions.com.openai.review` in `plugin.json`. The domain-verification token goes in the
Pi's `.env` as `OPENAI_APPS_CHALLENGE`, never in this folder.
