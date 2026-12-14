# Local AI

In **Apps → Local AI**, choose **Edit runtimes**. Save the settings in `local-ai.json` in the Lastra data directory. Leave the list empty to disable all requests. Add only the local services you run.

```json
{
  "version": 1,
  "runtimes": [
    { "provider": "ollama", "port": 11434 },
    { "provider": "lmstudio", "port": 1234 },
    { "provider": "openai", "port": 8000 }
  ]
}
```

Lastra connects directly to the configured ports on `127.0.0.1` with no credentials or redirects. The view refreshes every 30 seconds while visible. Tap **Open runtime** to open that server in the browser.

- Ollama combines [installed models](https://docs.ollama.com/api/tags) and [running models](https://docs.ollama.com/api/ps). It distinguishes disk size, loaded size and VRAM.
- LM Studio lists [installed models and loaded instances](https://lmstudio.ai/docs/developer/rest/list). Disk size is shown separately from memory. Each instance has its own [unload action](https://lmstudio.ai/docs/developer/rest/unload).
- Other OpenAI-compatible servers expose the model list through `/v1/models`. Lastra leaves loading state and memory unknown and offers no unload command through this list.

To free memory on a supported server, choose **Unload** and confirm within five seconds. This may interrupt other clients. Lastra rechecks the instance before sending the command and verifies it disappeared from the running list. Model files stay on disk. Ollama uses the [keep_alive option](https://docs.ollama.com/faq) with a value of zero.
