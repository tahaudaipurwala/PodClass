# Speech samples and how they were checked

Each `.mp3` here is a PodClass voice reading its own greeting, made by the real server on 16 December 2026 (Kokoro model + Piper voice packs, run by sherpa-onnx).
`lesson-de/ru/tr/es.mp3` are one lesson segment each, made through the real lesson pipeline (lesson text in that language -> script check -> voice -> audio).

## How "checked" was measured (and what it does NOT prove)

A multilingual Whisper-small model transcribed each sample, and the transcript was compared with the sentence that was spoken
(`similarity` = character match 0..1, `detected` = the language Whisper thought it heard). A high score means a machine could understand the voice.
It does **not** prove the voice sounds natural, correct in accent, or pleasant: only a human listener can say that. Hindi scores lower because Whisper writes Hindi
in a different spelling than the sample.

| voice | detected | similarity | what Whisper heard |
|---|---|---|---|
| `en-maya` | en | 1.00 | Hello, I am Maya. Let us learn something new together. |
| `en-daniel` | en | 0.99 | Hello, I am Daniels. Let us learn something new together. |
| `en-eli` | en | 1.00 | Hello, I am Eli. Let us learn something new together. |
| `hi-asha` | hi | 0.78 | नमस्ते में आशाहु आई मिलकर क |
| `hi-meera` | hi | 0.74 | नमस्ते मैं मीरा हु आये मिलकर |
| `hi-ravi` | hi | 0.67 | नमस्ते मैं रवी हूं आई ए मि |
| `hi-kabir` | hi | 0.59 | नमस्ते मैं कभीर हूं आईे म |
| `es-lucia` | es | 0.93 | Gólar, soy Lucía. Aprendamos algo nuevo juntos. |
| `es-alex` | es | 0.97 | Hola, soy Alex. Aprendamos algo nuevo juntos. |
| `fr-camille` | fr | 1.00 | Bonjour, je suis Camille. Apprenons quelque chose de nouveau ensemble. |
| `it-giulia` | it | 1.00 | Ciao, sono Giulia, impariamo qualcosa di nuovo insieme. |
| `it-marco` | it | 1.00 | Ciao, sono Marco, impariamo qualcosa di nuovo insieme. |
| `pt-beatriz` | pt | 0.87 | O Lask é o som abatriz. Vamos aprender algo novo juntos. |
| `pt-pedro` | pt | 1.00 | Olá, eu sou o Pedro. Vamos aprender algo novo juntos. |
| `de-sam` | de | 1.00 | Hallo, ich bin Sam. Lass uns gemeinsam etwas Neues lernen. |
| `de-kim` | de | 0.86 | Wir sind Kim. Lass uns gemeinsam etwas neues lernen. |
| `ru-sam` | ru | 0.91 | Да, стойте. Я сам. Давайте вместе узнаем что-нибудь новое. |
| `tr-sam` | tr | 0.95 | Merhaba, ben Sam, birlikte yeni bir şey öğrenilin. |
| `nl-sam` | nl | 0.97 | Hallo, ik ben San. Laten we samen iets nieuws leren. |
| `uk-sam` | uk | 1.00 | Привіт, я Сем. Давайте разом дізнаємося щось нове. |
| `pl-sam` | pl | 0.94 | Jestem sam. Nauczmy się razem czegoś nowego. |
| `cs-sam` | cs | 0.97 | Ahoj, jsem sam. Pojdme se spolu naučit něco nového. |
| `sk-sam` | sk | 0.73 | Ale sam sa, poďme sa spolu naučí k nie |
| `sl-sam` | hr | 0.82 | Gilbio, ja sam sam, naučimo se skupaj nikaj noveda |
| `sv-sam` | sv | 1.00 | Hej, jag heter Sam. Låt oss lära oss något nytt tillsammans. |
| `da-sam` | da | 0.95 | "Paj, jeg hedder Sam, lad os lære noget nyt sammen |
| `no-sam` | no | 1.00 | Hei, jeg heter Sam. La oss lære noe nytt sammen |
| `fi-sam` | fi | 0.79 | Ei poleen rarararaa, että saa opitaan yhdessä jotain uutta. |
| `ro-sam` | ro | 0.87 | Stălu, eu sunt Sam. Hai să învățăm ceva nou în |
| `hu-sam` | hu | 0.58 | Szér és sámbadjó, tanuljunk együtt val |
| `fa-sam` | fa | 0.57 | سلام، منسان استن. بیئید با هم چ |
| `vi-sam` | vi | 1.00 | Xin chào, tôi là Sam chúng ta hãy cùng học điều gì đó mới nhé |

## Voices tried and removed

| Language | Why it is not shipped |
|---|---|
| Greek, Georgian, Kazakh, Nepali, Swahili, Malayalam | The pack produced noise or repeated syllables (similarity 0.00-0.22). |
| Ukrainian | Works only because the engine feeds this pack letters instead of phonemes (it was silent before that fix). |
| Turkish "dfki", Russian "irina", Catalan, Arabic, Indonesian | Licence is non-commercial, unknown, share-alike or unclear on the model card; see `LICENCE_INVENTORY.md`. |
| Chinese, Japanese, Korean, Mongolian, Thai, Bengali, Tamil, Telugu, Marathi, Urdu | No openly licensed voice that passed the checks; lessons are written and shown in these languages but stay text-only. |

Lower-confidence voices that were kept: Slovak, Hungarian, Persian, Finnish (similarity 0.57-0.79; understandable in part).
