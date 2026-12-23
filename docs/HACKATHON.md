# PodClass: ideas to stand out in a hackathon

Honest note first: nobody can promise a win. Judges reward a clear problem, a working demo, real impact and a story. What follows are features ranked by how much they add for the effort, and a demo plan. Anything marked "needs a real model/device" has NOT been verified in this repository yet.

## What you already have that most teams will not
Spoken lessons from notes, photos and PDFs; two- and three-host podcasts; live voice chat with characters; viva (oral exam) practice; quizzes with scores; study planner; fact-checking of claims against your own notes; sharing by private link; offline use; MP3/ZIP/PDF/PPTX export; your own consented voice; many languages including Hindi; per-user privacy; keys only on the server.

## Ranked feature ideas

| # | Idea | Why judges care | Effort | Needs |
|---|------|-----------------|--------|-------|
| 1 | **Mastery map**: one dashboard of what you know per topic across all lessons, quizzes and viva answers, with "you will probably forget these tomorrow" reminders (spaced repetition already exists, this joins the data) | Shows learning science, not just a chatbot | Medium | nothing new |
| 2 | **Phone-call tutor for feature phones** (a number you call, speak, and hear the lesson; low bandwidth) | Reaches students without smartphones; strong India story | High | Twilio-style telephony (paid/free trial), real test |
| 3 | **Camera homework helper**: point at a problem, hear a step-by-step spoken solution, ask "why this step" | Instantly understandable demo | Medium (photo reading exists) | real model quality check |
| 4 | **Teacher/classroom mode**: class code, teacher shares a syllabus, class sees quizzes, teacher sees weak topics without student names | Real adoption path, schools | Medium-high | nothing new |
| 5 | **Hands-free mode**: whole app by voice, for walking, driving to college, or low vision | Accessibility is a scoring area | Medium | real device testing |
| 6 | **Hinglish / code-switching** voice and text (mix Hindi and English naturally) | Real behaviour of Indian students | Medium | real model quality check |
| 7 | **Video export**: slides plus narration as an MP4 for sharing | Shareable output, great social demo | Medium | ffmpeg on the server |
| 8 | **Study rooms**: two friends listen to the same lesson and quiz each other live | Social hook | High | realtime channel |
| 9 | **Streaks, XP and badges** (honest, no dark patterns) | Retention | Low | nothing new |
| 10 | **Evidence panel**: tap any sentence of a lesson to see the exact line of your notes it came from, or "added by the AI" | Trust and anti-hallucination; fits your "zero unverified claims" rule | Medium | nothing new |

Best three for a short build: **1, 10, 9** (no new services, strong story: "an AI tutor you can check and that remembers what you know").

## Demo plan (3 minutes)
1. 15 s: the problem (students have notes but no time to read; many learn better by listening).
2. 45 s: paste notes or photo, hear the lesson, tap "Ask", interrupt it in Hindi.
3. 45 s: turn the same notes into a podcast, export MP3.
4. 45 s: quiz, then the mastery map (idea 1) showing weak topics and tomorrow's plan.
5. 30 s: privacy and honesty: keys stay on the server, AI says when it adds beyond your notes (idea 10), works offline.

## Before presenting, measure real things
- Run a tiny test with 5 to 10 students: minutes to understand a topic, score before and after. Report only what you measure.
- Record the demo on a real phone in advance as a backup.
- Do not claim accuracy numbers you have not measured.
