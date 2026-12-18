# End-to-end smoke test (real server, stand-in model)

`fake_all.py` is a stand-in language model that answers every kind of PodClass request (lesson, podcast, long-session plan, tutor answer, agent step). `drive.py` runs 62 checks through the real HTTP API; `ui.cjs` drives the real pages in Chromium (25 checks). Run on Linux/macOS with a speech-enabled build:

    python3 fake_all.py llm.log &           # port 18990
    # backend/.env: PODCLASS_LOCAL_LLM_URL=http://127.0.0.1:18990, PODCLASS_CLOUD_VOICE=off, speech model dirs
    podclass_server --port 8101 ... ; python3 drive.py

It proves the plumbing. It does not prove that Gemini answers well, how voices sound, or that anything works on Windows.
