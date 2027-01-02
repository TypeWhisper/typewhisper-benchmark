/**
 * The interface in German, keyed by the English text in the code. i18n.test.ts fails when an entry is
 * missing, unused or has other placeholders. Model names, WER, CER, RTF and DER stay as they are.
 */
import type { Messages } from "../lib/i18n";
import { deData } from "./de-data";

const ui: Messages = {
  "WER, the word error rate, is the share of words a model gets wrong, leaves out or adds. Lower is better.":
    "Die WER, die Wortfehlerrate, ist der Anteil der Wörter, die ein Modell falsch schreibt, auslässt oder hinzufügt. Niedriger ist besser.",
  "Built from the runner's result files on {generatedAt} · data {version}":
    "Erstellt aus den Ergebnisdateien vom {generatedAt} · Daten {version}",
  "More": "Mehr",
  "Method": "Methode",
  "Add your computer": "Deinen Computer hinzufügen",
  "{documentTitle} · TypeWhisper STT Benchmark": "{documentTitle} · TypeWhisper STT-Benchmark",
  "The link named a model this benchmark does not have: {ids}. Showing the rest.":
    "Der Link nennt ein Modell, das dieser Benchmark nicht hat: {ids}. Der Rest wird angezeigt.",
  "The link named models this benchmark does not have: {ids}. Showing the rest.":
    "Der Link nennt Modelle, die dieser Benchmark nicht hat: {ids}. Der Rest wird angezeigt.",
  "Dismiss": "Schließen",
  "Loading benchmark results…": "Benchmark-Ergebnisse werden geladen …",
  "The benchmark data did not load.": "Die Benchmark-Daten konnten nicht geladen werden.",
  "Try again": "Erneut versuchen",
  "Skip to content": "Zum Inhalt springen",
  "Models to compare": "Modelle für den Vergleich",
  "Compare": "Vergleich",
  "Remove {name}": "{name} entfernen",
  "Clear": "Leeren",
  "Compare {count}": "{count} vergleichen",
  "Pick one more": "Noch eins auswählen",
  "Measured on": "Gemessen auf",
  "Search devices": "Geräte suchen",
  "Devices": "Geräte",
  "No device matches “{query}”.": "Kein Gerät passt zu „{query}“.",
  "Language": "Sprache",
  "All languages side by side": "Alle Sprachen nebeneinander",
  "All languages": "Alle Sprachen",
  "Search": "Suche",
  "Search models": "Modelle suchen",
  "Tier": "Stufe",
  "Core suites": "Haupttestreihen",
  "Diagnostic suites": "Diagnosetestreihen",
  "All suites": "Alle Testreihen",
  "Category": "Kategorie",
  "All categories": "Alle Kategorien",
  "Audio": "Audio",
  "All audio": "Alle Aufnahmen",
  "Real recordings": "Echte Aufnahmen",
  "Synthetic (TTS)": "Synthetisch (TTS)",
  "Runs on": "Läuft",
  "Local and cloud": "Lokal und Cloud",
  "On device": "Auf dem Gerät",
  "Cloud API": "Cloud-API",
  "All models": "Alle Modelle",
  "TypeWhisper engines": "TypeWhisper-Engines",
  "Candidates": "Kandidaten",
  "Their references do not match the audio, so every model scores about 90% WER there.":
    "Ihre Referenztexte passen nicht zu den Aufnahmen, deshalb kommt dort jedes Modell auf etwa 90 % WER.",
  "Include accented speech": "Sprache mit Akzent einbeziehen",
  "Filters": "Filter",
  "Reset filters": "Filter zurücksetzen",
  "Leaderboard": "Rangliste",
  "Models": "Modelle",
  "Suites": "Testreihen",
  "Diarization": "Sprechererkennung",
  "Copy link": "Link kopieren",
  "Copy a link to exactly this view": "Link zu genau dieser Ansicht kopieren",
  "Link copied": "Link kopiert",
  "Copy failed": "Kopieren fehlgeschlagen",
  "Link copied to the clipboard": "Link in die Zwischenablage kopiert",
  "TypeWhisper <span>STT Benchmark</span>": "TypeWhisper <span>STT-Benchmark</span>",
  "Views": "Ansichten",
  "Source and raw results on GitHub": "Quellcode und Rohdaten auf GitHub",
  "computed on the phone:": "auf dem Smartphone berechnet:",
  "ran on fewer suites": "weniger Testreihen gelaufen",
  "better": "besser",
  "lower is better": "niedriger ist besser",
  "higher is better": "höher ist besser",
  "Model": "Modell",
  "Compare {name}": "{name} vergleichen",
  "Up to {MAX_COMPARE} models": "Höchstens {MAX_COMPARE} Modelle",
  "Add {name} to the comparison": "{name} zum Vergleich hinzufügen",
  "Add a model": "Modell hinzufügen",
  "Six models at most": "Höchstens sechs Modelle",
  "TypeWhisper engine": "TypeWhisper-Engine",
  "WER, measured by TypeWhisper with the same model": "WER, von TypeWhisper mit demselben Modell gemessen",
  "WER, from the Mac": "WER, vom Mac",
  "WER, computed on the phone": "WER, auf dem Smartphone berechnet",
  "WER, from the Mac or computed on the phone": "WER, vom Mac oder auf dem Smartphone berechnet",
  "Sorted by": "Sortiert nach",
  "Best first": "Beste zuerst",
  "Worst first": "Schlechteste zuerst",
  "{time} after idle": "{time} nach Leerlauf",
  "{size} file": "Datei {size}",
  "Not measured yet: {languages}": "Noch nicht gemessen: {languages}",
  "Differs (here / full benchmark): {values}": "Weicht ab (hier / großer Benchmark): {values}",
  "Sample only, other model file (here / full benchmark): {values}": "Nur Stichprobe, andere Modelldatei (hier / großer Benchmark): {values}",
  "Not supported: {languages}": "Nicht unterstützt: {languages}",
  "{category} only": "nur {category}",
  "real recordings only": "nur echte Aufnahmen",
  "synthetic clips only": "nur synthetische Clips",
  "WER and CER pool the {suites} of each language over clips{extra}.":
    "WER und CER fassen für jede Sprache die Clips der {suites} zusammen{extra}.",
  "Accented-speech suites are included, as in the PR tables; their references do not match the audio, which raises every model's WER. ":
    "Die Testreihen mit Akzent sind wie in den PR-Tabellen enthalten. Ihre Referenztexte passen nicht zu den Aufnahmen, das erhöht die WER aller Modelle. ",
  "Accented-speech suites are left out: their references do not match the audio, so every model scores about 90% there. ":
    "Die Testreihen mit Akzent fehlen hier: Ihre Referenztexte passen nicht zu den Aufnahmen, deshalb kommt dort jedes Modell auf etwa 90 %. ",
  "Leave them out": "Weglassen",
  "Include them": "Einbeziehen",
  "Reference: {text}": "Referenz: {text}",
  "(reference: {ref})": "(Referenz: {ref})",
  "Extra word": "Zusätzliches Wort",
  "(extra word)": "(zusätzliches Wort)",
  "Missing: {text}": "Fehlt: {text}",
  "missing:": "fehlt:",
  "<span>wavy</span> wrong or extra word · <del>struck</del> missing word. Words are compared after lowercasing and removing punctuation; the WER score also forgives number spelling and a few other differences, so it can count fewer errors than marked.":
    "<span>gewellt</span>: falsches oder zusätzliches Wort · <del>durchgestrichen</del>: fehlendes Wort. Verglichen wird in Kleinschreibung und ohne Satzzeichen. Die WER verzeiht außerdem die Schreibweise von Zahlen und ein paar weitere Unterschiede, sie kann also weniger Fehler zählen als markiert sind.",
  "Not run": "Nicht gelaufen",
  "Skipped (language not supported)": "Übersprungen (Sprache nicht unterstützt)",
  "Error: {text}": "Fehler: {text}",
  "no transcript": "kein Transkript",
  "Empty transcript": "Leeres Transkript",
  "Suite": "Testreihe",
  "Order": "Reihenfolge",
  "Biggest gap first": "Größter Abstand zuerst",
  "Most errors first": "Meiste Fehler zuerst",
  "Suite order": "Wie in der Testreihe",
  "Only where transcripts differ": "Nur wo sich Transkripte unterscheiden",
  "Only clips with errors": "Nur Clips mit Fehlern",
  "This suite's references do not match its audio (see PR #6), so every model looks wrong here. The marks below say little about the models.":
    "Die Referenztexte dieser Testreihe passen nicht zu den Aufnahmen (siehe PR #6), deshalb sieht hier jedes Modell falsch aus. Die Markierungen unten sagen wenig über die Modelle.",
  "Loading transcripts…": "Transkripte werden geladen …",
  "Could not load the transcripts ({error}).": "Die Transkripte konnten nicht geladen werden ({error}).",
  "No references for this suite, so transcripts are shown without marks.":
    "Für diese Testreihe gibt es keine Referenztexte, die Transkripte stehen deshalb ohne Markierungen da.",
  "{count} of {total} clips · transcripts from the first run":
    "{count} von {total} Clips · Transkripte aus dem ersten Durchlauf",
  " (some models ran each clip 3 times)": " (einige Modelle haben jeden Clip dreimal verarbeitet)",
  "No clip matches. Clear the checkbox to see all clips.":
    "Kein passender Clip. Entferne das Häkchen, um alle Clips zu sehen.",
  "Link to this clip": "Link zu diesem Clip",
  "Reference": "Referenz",
  "Word error rate on this clip": "Wortfehlerrate bei diesem Clip",
  "Show {min} more clips": "{min} weitere Clips anzeigen",
  "Show top {limit}": "Nur die ersten {limit} anzeigen",
  "Show all {count}": "Alle {count} anzeigen",
  "Arrow keys step through the models from fastest to slowest; Enter opens the model. The table below lists every value.":
    "Mit den Pfeiltasten gehst du die Modelle vom schnellsten zum langsamsten durch, Enter öffnet das Modell. Die Tabelle darunter enthält alle Werte.",
  "Ran on fewer of these suites; not directly comparable.":
    "Weniger dieser Testreihen gelaufen, nicht direkt vergleichbar.",
  "Not trained for this language.": "Nicht für diese Sprache trainiert.",
  "On the frontier: nothing is both faster and more accurate.":
    "Auf der Bestlinie: Kein Modell ist schneller und zugleich genauer.",
  "▲ 1 model sits above {yMax} and is pinned to the top edge.":
    "▲ 1 Modell liegt über {yMax} und steht am oberen Rand.",
  "▲ {count} models sit above {yMax} and are pinned to the top edge.":
    "▲ {count} Modelle liegen über {yMax} und stehen am oberen Rand.",
  "TypeWhisper ships this model ({plugin} plugin) as the plugin's default.":
    "TypeWhisper bietet dieses Modell an (Plugin {plugin}), als Voreinstellung des Plugins.",
  "TypeWhisper ships this model ({plugin} plugin).":
    "TypeWhisper bietet dieses Modell an (Plugin {plugin}).",
  "TypeWhisper ships this model as the plugin's default.":
    "TypeWhisper bietet dieses Modell an, als Voreinstellung des Plugins.",
  "TypeWhisper ships this model.": "TypeWhisper bietet dieses Modell an.",
  "TW default": "TW-Standard",
  "TypeWhisper default": "TypeWhisper-Standard",
  "Candidate": "Kandidat",
  "Probe": "Versuch",
  "Middle value of 1 submission from the community": "Mittlerer Wert aus 1 Einsendung der Community",
  "Middle value of {count} submissions from the community":
    "Mittlerer Wert aus {count} Einsendungen der Community",
  "Community · {submissions}": "Community · {submissions}",
  "submission": "Einsendung",
  "submissions": "Einsendungen",
  "Measured by TypeWhisper": "Von TypeWhisper gemessen",
  "Community": "Community",
  "AMI meetings, table microphone": "AMI-Besprechungen, Tischmikrofon",
  "Table mic": "Tischmikrofon",
  "16 AMI test meetings (9 h) recorded by one microphone of the array on the table: far field, people talk over each other. Closest to a phone or laptop lying on a meeting table.":
    "16 AMI-Testbesprechungen (9 h), aufgenommen mit einem Mikrofon der Anordnung auf dem Tisch: große Entfernung, alle reden durcheinander. Am nächsten an einem Smartphone oder Laptop auf dem Besprechungstisch.",
  "AMI meetings, headsets": "AMI-Besprechungen, Headsets",
  "Headsets": "Headsets",
  "The same 16 meetings from the mixed close-talk headsets: clean audio, the same overlap. Most published AMI numbers use this mix.":
    "Dieselben 16 Besprechungen aus den zusammengemischten Headsets: sauberer Ton, gleich viel Durcheinanderreden. Die meisten veröffentlichten AMI-Zahlen nutzen diese Mischung.",
  "Synthetic conversations": "Synthetische Gespräche",
  "Synthetic": "Synthetisch",
  "20 conversations from VoxPopuli parliament speech in German, English, French, Spanish, Italian and German/English, 2 to 6 speakers, 1 to 8 minutes, no overlap. Tests speaker counts and languages.":
    "20 Gespräche aus Parlamentsreden (VoxPopuli) auf Deutsch, Englisch, Französisch, Spanisch, Italienisch und Deutsch/Englisch, 2 bis 6 Sprecher, 1 bis 8 Minuten, ohne Überlappung. Prüft Sprecherzahlen und Sprachen.",
  "Manual word annotation; short pauses inside a turn count as speech. pyannote-based engines are trained on this convention.":
    "Wortweise von Hand markiert, kurze Pausen innerhalb eines Redebeitrags zählen als Sprache. Engines auf Basis von pyannote sind auf diese Konvention trainiert.",
  "Forced alignment": "Automatische Ausrichtung",
  "NTT's Montreal Forced Aligner labels with tight word boundaries; the protocol of NVIDIA's Nemotron model card.":
    "NTTs Markierungen aus dem Montreal Forced Aligner mit engen Wortgrenzen, das Protokoll aus NVIDIAs Nemotron-Modellkarte.",
  "Exact": "Exakt",
  "Utterance boundaries of the concatenated recordings.":
    "Äußerungsgrenzen der aneinandergehängten Aufnahmen.",
  "Compare models": "Modelle vergleichen",
  "Speaker diarization": "Sprechererkennung",
  "Speech-to-text leaderboard": "Speech-to-Text-Rangliste",
  "Word error rate": "Wortfehlerrate",
  "Character error rate": "Zeichenfehlerrate",
  "Punct": "Satzzeichen",
  "Punctuation score": "Wertung Satzzeichen",
  "Fmt": "Format",
  "Formatting score": "Wertung Formatierung",
  "Digits": "Ziffern",
  "Numbers written as digits": "Zahlen in Ziffern geschrieben",
  "Terms": "Fachwörter",
  "Key terms transcribed": "Erkannte Fachbegriffe",
  "ms/clip": "ms/Clip",
  "Time per clip": "Zeit pro Clip",
  "Real-time factor": "Echtzeitfaktor",
  "Speed": "Tempo",
  "Speed factor": "Tempofaktor",
  "10 s clip": "10-s-Clip",
  "Wait for a 10 s clip": "Wartezeit bei einem 10-s-Clip",
  "After idle": "Nach Leerlauf",
  "Wait for a 10 s clip after a cold start": "Wartezeit bei einem 10-s-Clip nach einem Kaltstart",
  "Memory": "Speicher",
  "Peak memory": "Spitzenwert Speicher",
  "Price per audio hour": "Preis pro Audiostunde",
  "English": "Englisch",
  "German": "Deutsch",
  "French": "Französisch",
  "Spanish": "Spanisch",
  "Italian": "Italienisch",
  "Portuguese": "Portugiesisch",
  "Dutch": "Niederländisch",
  "Russian": "Russisch",
  "Auto-detect": "Automatische Erkennung",
  "Auto": "Auto",
  "Clean speech": "Saubere Sprache",
  "Noisy environment": "Laute Umgebung",
  "Accented speech": "Sprache mit Akzent",
  "Code dictation": "Code-Diktat",
  "Whispered and low quality": "Geflüstert und schlechte Qualität",
  "Code-switching": "Sprachwechsel",
  "Punctuation and formatting": "Satzzeichen und Formatierung",
  "Number formatting": "Zahlenformatierung",
  "Long-form speech": "Lange Aufnahmen",
  "Hard cases": "Schwierige Fälle",
  "Medical speech": "Medizinische Sprache",
  "Legal speech": "Juristische Sprache",
  "core suites": "Haupttestreihen",
  "diagnostic suites": "Diagnosetestreihen",
  "core and diagnostic suites": "Haupt- und Diagnosetestreihen",
  "all suites": "alle Testreihen",
  "accented speech excluded": "Sprache mit Akzent ausgenommen",
  "{what}, {lang}: mean over clips of the {scopeText}. Normalized: case, punctuation and number spelling are forgiven. Lower is better.":
    "{what}, {lang}: Mittelwert über alle Clips dieser Auswahl: {scopeText}. Normalisiert: Groß- und Kleinschreibung, Satzzeichen und die Schreibweise von Zahlen zählen nicht. Niedriger ist besser.",
  "Punctuation score on Punctuation & Formatting ({lang}): how much of the reference punctuation the transcript reproduces. Higher is better.":
    "Wertung der Satzzeichen in der Testreihe Satzzeichen und Formatierung ({lang}): wie viele Satzzeichen der Referenz das Transkript wiedergibt. Höher ist besser.",
  "Formatting score on Common Voice English (real voices): case, punctuation and digits against the formatted references. Higher is better.":
    "Wertung der Formatierung bei Common Voice Englisch (echte Stimmen): Großschreibung, Satzzeichen und Ziffern gegen die formatierten Referenztexte. Höher ist besser.",
  "Share of Number Formatting ({lang}) clips in which every number of the reference (\"2,400\", \"2:30\", \"15th\") appears exactly as written, as a whole number. Higher is better.":
    "Anteil der Clips aus der Testreihe Zahlenformatierung ({lang}), in denen jede Zahl der Referenz (zum Beispiel „2.400“, „14:30“ oder „15.“) genau so und als ganze Zahl im Transkript steht. Höher ist besser.",
  "Mean time per clip over all of the model's clips. Measured inside each runtime (cloud APIs include the network), so compare across runtimes with care. Lower is better.":
    "Mittlere Zeit pro Clip über alle Clips des Modells. Gemessen innerhalb der jeweiligen Laufzeitumgebung (bei Cloud-APIs mit Netzwerk), deshalb zwischen Laufzeitumgebungen nur mit Vorsicht vergleichen. Niedriger ist besser.",
  "Real-time factor: processing time divided by audio length, over all clips. Lower is better.":
    "Echtzeitfaktor: Verarbeitungszeit geteilt durch Audiolänge, über alle Clips. Niedriger ist besser.",
  "Speed M1": "Tempo M1",
  "Speed factor: seconds of audio transcribed per second, on a fixed set of 30 English clips (3-20 s), measured on a {machine} one model and one clip at a time. Local models only. Higher is better.":
    "Tempofaktor: transkribierte Audiosekunden pro Sekunde bei einem festen Satz von 30 englischen Clips (3 bis 20 s), gemessen auf diesem Rechner: {machine}. Immer nur ein Modell und ein Clip gleichzeitig. Nur lokale Modelle. Höher ist besser.",
  "List price per hour of audio for the cloud APIs, from the providers' price pages. Hover a value for the price as stated and how it is billed. Local models run on your device and have no price per hour. Lower is better.":
    "Listenpreis der Cloud-APIs pro Audiostunde, von den Preisseiten der Anbieter. Fahre über einen Wert, um den Preis im Wortlaut und die Abrechnung zu sehen. Lokale Modelle laufen auf deinem Gerät und haben keinen Stundenpreis. Niedriger ist besser.",
  "Speed M5": "Tempo M5",
  "$/audio h": "$/Audio-h",
  "CV-EN fmt": "CV-EN Format",
  "Punct {langLabel}": "Satzzeichen {langLabel}",
  "Digits {langLabel}": "Ziffern {langLabel}",
  "CV fmt": "CV Format",
  "short": "kurz",
  "medium": "mittel",
  "long": "lang",
  "median per clip: {times}": "Median pro Clip: {times}",
  "English clips with a {lang} language hint": "englische Clips mit Sprachvorgabe {lang}",
  "measured {at}": "gemessen am {at}",
  "price list of {asOf}": "Preisliste, Stand {asOf}",
  "Core ML on CPU": "Core ML auf der CPU",
  "Offered in TypeWhisper for {system}.": "In TypeWhisper für {system} verfügbar.",
  "Speed factor on the {phone}: seconds of audio transcribed per second, on 20 of the 30 English clips used on the Mac. Higher is better.":
    "Tempofaktor auf diesem Gerät ({phone}): transkribierte Audiosekunden pro Sekunde, bei 20 der 30 englischen Clips, die auf dem Mac laufen. Höher ist besser.",
  "Speed factor on the {phone}: seconds of audio transcribed per second, on the same 30 English clips as on the Mac. Higher is better.":
    "Tempofaktor auf diesem Gerät ({phone}): transkribierte Audiosekunden pro Sekunde, bei denselben 30 englischen Clips wie auf dem Mac. Höher ist besser.",
  "Time until the text of a 10 s clip is there on the {phone}, with the model loaded. Lower is better.":
    "Zeit, bis der Text eines 10-s-Clips auf diesem Gerät ({phone}) da ist, bei geladenem Modell. Niedriger ist besser.",
  "The same 10 s clip when the model first has to be loaded, with its files still in the system's file cache. Lower is better.":
    "Derselbe 10-s-Clip, wenn das Modell erst geladen werden muss. Seine Dateien liegen dabei noch im Dateicache des Systems. Niedriger ist besser.",
  "The same 10 s clip when the model first has to be loaded from storage. Lower is better.":
    "Derselbe 10-s-Clip, wenn das Modell erst aus dem Speicher des Geräts geladen werden muss. Niedriger ist besser.",
  "GPU memory": "GPU-Speicher",
  "How much more of the graphics card's memory is in use with the model, at its highest point. Lower is better.":
    "Wie viel mehr Speicher der Grafikkarte mit dem Modell höchstens belegt ist. Niedriger ist besser.",
  "How much the process grows with the model, at its highest point. Counted differently than on phones. Lower is better.":
    "Wie stark der Prozess mit dem Modell höchstens wächst. Anders gezählt als auf Smartphones. Niedriger ist besser.",
  "How much the process grows with the model, at its highest point, without model files that a runtime maps instead of loading. Counted differently than on phones. Lower is better.":
    "Wie stark der Prozess mit dem Modell höchstens wächst, ohne Modelldateien, die eine Laufzeitumgebung einblendet statt lädt. Anders gezählt als auf Smartphones. Niedriger ist besser.",
  "Most memory iOS counted for the app on the {phone}, with what the GPU and the Neural Engine use. Counted differently than on Android. Lower is better.":
    "Höchster Speicherwert, den iOS auf diesem Gerät ({phone}) für die App gezählt hat, mit allem, was GPU und Neural Engine nutzen. Anders gezählt als auf Android. Niedriger ist besser.",
  "Most memory the model and its runtime took on the {phone}, without the mapped model file. Counted differently than on the iPhone. Lower is better.":
    "Höchster Speicherbedarf von Modell und Laufzeitumgebung auf diesem Gerät ({phone}), ohne die eingeblendete Modelldatei. Anders gezählt als auf dem iPhone. Niedriger ist besser.",
  "The model does not support {lang}": "Das Modell unterstützt {lang} nicht",
  "not yet": "noch nicht",
  "{lang} is not measured on the phone yet": "{lang} ist auf dem Smartphone noch nicht gemessen",
  "Mac value; in a sample on the phone {same} of {clips} clips had the same words":
    "Wert vom Mac; in einer Stichprobe auf dem Smartphone hatten {same} von {clips} Clips dieselben Wörter",
  "computed on the phone": "auf dem Smartphone berechnet",
  "measured by TypeWhisper with the same model": "von TypeWhisper mit demselben Modell gemessen",
  "{lang} is not measured yet": "{lang} ist noch nicht gemessen",
  "differs": "weicht ab",
  "sample only": "Stichprobe",
  "{lang} differs: {here} here, {reference} in our full benchmark, on the same {clips} clips":
    "{lang} weicht ab: {here} hier, {reference} in unserem großen Benchmark, bei denselben {clips} Clips",
  "{lang} is only measured in a sample, with another model file: {here} here, {reference} in our full benchmark, on the same {clips} clips":
    "{lang} ist nur als Stichprobe gemessen, mit einer anderen Modelldatei: {here} hier, {reference} in unserem großen Benchmark, bei denselben {clips} Clips",
  "middle of {submissions} submissions, latest {at}":
    "mittlerer Wert aus {submissions} Einsendungen, zuletzt am {at}",
  "model file {sizeMb} MB · {measured}": "Modelldatei {sizeMb} MB · {measured}",
  "the first use after installing took {round} s · {measured}":
    "die erste Nutzung nach der Installation dauerte {round} s · {measured}",
  "The 10 s clip came back without text in this run, so there is no time for it":
    "Der 10-s-Clip kam in diesem Durchlauf ohne Text zurück, deshalb gibt es dafür keine Zeit",
  "no value": "kein Wert",
  "In this run {runtime} got whole recordings and returned no text for {emptyClips} of {setClips} clips, so there is no speed":
    "In diesem Durchlauf bekam {runtime} ganze Aufnahmen und lieferte bei {emptyClips} von {setClips} Clips keinen Text, deshalb gibt es kein Tempo",
  "free": "gratis",
  "pts": "Pkt.",
  "and": "und",
  "Runs on your device: no price per hour": "Läuft auf deinem Gerät: kein Stundenpreis",
  "No list price recorded for this model": "Für dieses Modell ist kein Listenpreis erfasst",
  "No speed run on the {speedMachineLabel}: local models only, and only those measured there so far":
    "Keine Tempomessung auf diesem Rechner ({speedMachineLabel}): nur lokale Modelle, und nur die dort bisher gemessenen",
  "No speed run: only local models are measured, on the reference Mac mini":
    "Keine Tempomessung: nur lokale Modelle werden gemessen, auf dem Referenz-Mac-mini",
  "Skipped: the model does not support this language":
    "Übersprungen: Das Modell unterstützt diese Sprache nicht",
  "Not run on these clips": "Mit diesen Clips nicht gelaufen",
  "{n} clips": "{n} Clips",
  "not run on {names}, so not directly comparable":
    "nicht gelaufen: {names}, deshalb nicht direkt vergleichbar",
  "not trained for {lang}": "nicht für {lang} trainiert",
  "leaderboard · compare · model · suite · models · suites · about · submit":
    "leaderboard · compare · model · suite · models · suites · about · submit",
  "Up to six model ids, comma-separated: compared, or highlighted elsewhere":
    "Bis zu sechs Modell-IDs, durch Kommas getrennt: im Vergleich, sonst hervorgehoben",
  "One model id (model page)": "Eine Modell-ID (Modellseite)",
  "Suite id, e.g. clean-speech-mls-de (suite page, transcripts)":
    "ID der Testreihe, z. B. clean-speech-mls-de (Seite der Testreihe, Transkripte)",
  "Clip id inside the suite, e.g. de-clean-01": "ID des Clips in der Testreihe, z. B. de-clean-01",
  "all · en · de · ru · auto": "all · en · de · ru · auto",
  "core · diagnostic · all": "core · diagnostic · all",
  "Suite category, e.g. noisy-environment": "Kategorie der Testreihe, z. B. noisy-environment",
  "every category": "alle Kategorien",
  "all · public (real recordings) · synthetic": "all · public (echte Aufnahmen) · synthetic",
  "1 includes the accented-speech suites": "1 bezieht die Testreihen mit Akzent ein",
  "left out": "weggelassen",
  "all · local · cloud": "all · local · cloud",
  "all · engine · candidate (TypeWhisper status)": "all · engine · candidate (Status in TypeWhisper)",
  "Model search text": "Suchtext für Modelle",
  "Column: wer, cer, punct, fmt, digits, terms, ms, rtf, speed, speed-m1, price; with lang=all also wer-en, punct-de, …":
    "Spalte: wer, cer, punct, fmt, digits, terms, ms, rtf, speed, speed-m1, price; mit lang=all auch wer-en, punct-de, …",
  "asc · desc, only when not best-first": "asc · desc, nur wenn nicht die besten zuerst kommen",
  "best first": "beste zuerst",
  "Metric of the ranked chart (same ids as sort)": "Messwert des Balkendiagramms (dieselben IDs wie sort)",
  "the sort column": "die sortierte Spalte",
  "suite · category (compare breakdown)": "suite · category (Aufteilung im Vergleich)",
  "Parakeet Ultra vs. Cohere Transcribe 2 vs. Granite 5.0 2B on German, ordered by WER":
    "Parakeet Ultra vs. Cohere Transcribe 2 vs. Granite 5.0 2B auf Deutsch, nach WER sortiert",
  "German leaderboard, TypeWhisper engines only, ranked by punctuation":
    "Rangliste für Deutsch, nur TypeWhisper-Engines, nach Satzzeichen sortiert",
  "One clip of the MLS German suite with every model's transcript":
    "Ein Clip der deutschen MLS-Testreihe mit den Transkripten aller Modelle",
  "Parakeet Ultra's page with its Common Voice English transcripts":
    "Die Seite von Parakeet Ultra mit den Transkripten aus Common Voice Englisch",
  "How the numbers are made.": "So entstehen die Zahlen.",
  "Every model transcribes the same clips; the runner scores each transcript against its reference and stores one result file per model. This site pools those files at build time. Your voice, your microphone and your vocabulary can lead to other results.":
    "Jedes Modell transkribiert dieselben Clips. Das Messprogramm vergleicht jedes Transkript mit dem Referenztext und speichert pro Modell eine Ergebnisdatei. Diese Seite fasst die Dateien zusammen, wenn sie gebaut wird. Mit deiner Stimme, deinem Mikrofon und deinem Wortschatz können die Ergebnisse anders ausfallen.",
  "<strong>WER</strong> counts substituted, missing and extra words against the reference, divided by the reference's word count. It is <strong2>normalized</strong2>: case and punctuation are ignored and digits are spelled out before the comparison, so “352” matches “three hundred fifty-two”. A wrong number therefore counts per spelled-out word: “352” against “353” is one substitution among four words. This holds in English, German, French, Spanish, Italian and Dutch; Russian and Portuguese compare digits as written. <strong3>CER</strong3> does the same per character. Lower is better.":
    "Die <strong>WER</strong> zählt falsche, fehlende und zusätzliche Wörter gegenüber der Referenz und teilt sie durch die Wortzahl der Referenz. Sie ist <strong2>normalisiert</strong2>: Groß- und Kleinschreibung und Satzzeichen zählen nicht, und Ziffern werden vor dem Vergleich ausgeschrieben. „352“ passt also zu „dreihundertzweiundfünfzig“. Eine falsche Zahl zählt deshalb pro ausgeschriebenem Wort: Im Englischen ist „352“ statt „353“ ein Fehler unter vier Wörtern. Das gilt für Englisch, Deutsch, Französisch, Spanisch, Italienisch und Niederländisch. Russisch und Portugiesisch vergleichen Ziffern so, wie sie geschrieben sind. Die <strong3>CER</strong3> zählt genauso pro Zeichen. Niedriger ist besser.",
  "A language's WER pools the clips of its <strong>core suites</strong> (mean over clips, not over suites). Models that ran fewer of those suites are marked with an asterisk, because their average covers different clips.":
    "Die WER einer Sprache fasst die Clips ihrer <strong>Haupttestreihen</strong> zusammen (Mittelwert über Clips, nicht über Testreihen). Modelle mit weniger dieser Testreihen tragen ein Sternchen, weil ihr Mittelwert andere Clips abdeckt.",
  "The <strong>accented-speech</strong> suites are left out by default. Their references do not match the audio (found in PR #4 and #6), so every model scores about 90% there. Include them with the checkbox, or <code>acc=1</code> in a link, to reproduce the WER columns of the PR tables.":
    "Die Testreihen <strong>mit Akzent</strong> sind normalerweise ausgenommen. Ihre Referenztexte passen nicht zu den Aufnahmen (gefunden in PR #4 und #6), deshalb kommt dort jedes Modell auf etwa 90 %. Mit dem Häkchen oder <code>acc=1</code> im Link beziehst du sie ein und bekommst die WER-Spalten der PR-Tabellen.",
  "Dictation scores": "Wertungen fürs Diktieren",
  "<strong>Punct</strong>: the punctuation score on the Punctuation & Formatting suite of that language. <strong2>CV-EN fmt</strong2>: the formatting score (case, punctuation, digits) on Common Voice English, real voices with formatted references. Higher is better.":
    "<strong>Satzzeichen</strong>: die Wertung der Satzzeichen in der Testreihe Satzzeichen und Formatierung der jeweiligen Sprache. <strong2>CV-EN Format</strong2>: die Wertung der Formatierung (Großschreibung, Satzzeichen, Ziffern) bei Common Voice Englisch, echte Stimmen mit formatierten Referenztexten. Höher ist besser.",
  "<strong>Digits</strong>: the share of Number Formatting clips in which every number of the reference (“2,400”, “2:30”, “15th”) appears exactly as written there, as a whole number: “4322” does not count inside “43220”. The groups of a phone number may be written without their spaces. The normalized WER forgives spelled-out numbers; this shows what a dictation user would see. PR #11 matched substrings, so a few values here are lower than in its table; PR #10 used a different definition.":
    "<strong>Ziffern</strong>: der Anteil der Clips aus der Testreihe Zahlenformatierung, in denen jede Zahl der Referenz (im Englischen etwa „2,400“, „2:30“, „15th“) genau so und als ganze Zahl dasteht. „4322“ zählt nicht innerhalb von „43220“. Die Blöcke einer Telefonnummer dürfen ohne Leerzeichen geschrieben sein. Die normalisierte WER verzeiht ausgeschriebene Zahlen, dieser Wert zeigt, was beim Diktieren ankommt. PR #11 hat auch Teiltreffer gezählt, deshalb sind hier einige Werte niedriger als in der Tabelle dort. PR #10 nutzte eine andere Definition.",
  "<strong>Terms</strong>: on the medical suites, the share of each clip's medical terms (drug names, diagnoses, procedures, lab values) that the transcript contains as whole words, after the same normalization as the WER. A hyphen counts as a space (“Thorax CT”), but a misspelled or split term does not (“Biso Prolol”). One wrong drug name costs a single word of WER but matters far more in a doctor's letter.":
    "<strong>Fachwörter</strong>: in den medizinischen Testreihen der Anteil der Fachbegriffe eines Clips (Medikamente, Diagnosen, Eingriffe, Laborwerte), die als ganze Wörter im Transkript stehen, nach derselben Normalisierung wie bei der WER. Ein Bindestrich zählt als Leerzeichen („Thorax CT“), ein falsch geschriebener oder getrennter Begriff zählt nicht („Biso Prolol“). Ein falscher Medikamentenname kostet nur ein Wort WER, wiegt in einem Arztbrief aber viel schwerer.",
  "On the legal suites the key terms are legal terms (Verjährungsfrist, in dubio pro reo) and norm citations. A citation counts whether it is written or spelled out: “§ 823 Abs. 1 BGB” equals “Paragraf 823 Absatz 1 BGB”, “i. V. m.” equals “in Verbindung mit”, and the WER uses the same rule. A transcript that has neither “§” nor “Paragraf” (or “Paragraph”) loses the whole citation. The English, French, Spanish, Italian and Dutch suites follow the same idea: “§ 1983” equals “Section 1983”, “art. 1240” equals “article 1240”, “al. 2” equals “alinéa 2”, “co. 1” equals “comma 1”, “art. 6:162 BW” equals “artikel 6 162 BW”.":
    "In den juristischen Testreihen sind es Rechtsbegriffe (Verjährungsfrist, in dubio pro reo) und Normzitate. Ein Zitat zählt abgekürzt wie ausgeschrieben: „§ 823 Abs. 1 BGB“ entspricht „Paragraf 823 Absatz 1 BGB“, „i. V. m.“ entspricht „in Verbindung mit“, und die WER nutzt dieselbe Regel. Fehlen im Transkript „§“ und „Paragraf“ (oder „Paragraph“), zählt das ganze Zitat nicht. Die englischen, französischen, spanischen, italienischen und niederländischen Testreihen folgen demselben Prinzip: „§ 1983“ entspricht „Section 1983“, „art. 1240“ entspricht „article 1240“, „al. 2“ entspricht „alinéa 2“, „co. 1“ entspricht „comma 1“, „art. 6:162 BW“ entspricht „artikel 6 162 BW“.",
  "<strong>ms/clip</strong> is the mean time per clip over all of a model's clips; <strong2>RTF</strong2> divides processing time by audio length. Both are measured inside each runtime: the FluidAudio and MLX workers time the model call after loading, whisper.cpp starts whisper-cli and reloads the model for every clip, CrispASR is timed over a local HTTP round trip, and the cloud APIs include the network.":
    "<strong>ms/Clip</strong> ist die mittlere Zeit pro Clip über alle Clips eines Modells. <strong2>RTF</strong2> teilt die Verarbeitungszeit durch die Audiolänge. Beides wird innerhalb der jeweiligen Laufzeitumgebung gemessen: FluidAudio und MLX messen den Modellaufruf nach dem Laden, whisper.cpp startet whisper-cli und lädt das Modell für jeden Clip neu, CrispASR wird über eine lokale HTTP-Anfrage gemessen, und bei den Cloud-APIs ist das Netzwerk enthalten.",
  "Compare these within a runtime with confidence, and across runtimes as rough orders of magnitude. Local models ran on Apple silicon (an M5 Pro in the recent runs).":
    "Innerhalb einer Laufzeitumgebung lassen sich diese Werte gut vergleichen, dazwischen nur als grobe Größenordnung. Die lokalen Modelle liefen auf Apple-Chips (in den letzten Durchläufen auf einem M5 Pro).",
  "<strong>Speed</strong> is a separate, controlled measurement of local models, like the speed factor of Artificial Analysis: seconds of audio transcribed per second (higher is better). Every model transcribes the same 30 English clips, ten each of 3–6.5 s, 8–12 s and 12.5–20 s, on one reference machine, a Mac mini with an M5 Pro and 48 GB (<strong2>Speed M5</strong2>). <strong3>Speed M1</strong3> repeats the measurement on a MacBook Pro with an M1 Pro and 16 GB, to show what an older laptop gets; it runs on the power adapter with Low Power Mode off, and models that need more memory than 16 GB are left out. Models run one at a time and one clip at a time, never next to another benchmark, and only once the machine is idle. After loading the model and three untimed warm-up clips, three timed passes run over the set; each clip counts with its median time. Times are wall-clock from handing the audio file to the runtime until the text comes back, the same for every runtime. Hover a value for the median time of a short, medium and long clip, which is what a dictation waits for. Cloud APIs are not measured, and neither are whisper.cpp and Apple Speech, which this harness starts anew for every clip.":
    "<strong>Tempo</strong> ist eine eigene, kontrollierte Messung der lokalen Modelle, ähnlich dem Tempofaktor von Artificial Analysis: transkribierte Audiosekunden pro Sekunde (höher ist besser). Jedes Modell transkribiert dieselben 30 englischen Clips, je zehn mit 3 bis 6,5 s, 8 bis 12 s und 12,5 bis 20 s, auf einem Referenzrechner, einem Mac mini mit M5 Pro und 48 GB (<strong2>Tempo M5</strong2>). <strong3>Tempo M1</strong3> wiederholt die Messung auf einem MacBook Pro mit M1 Pro und 16 GB und zeigt, was ein älterer Laptop schafft. Er läuft am Netzteil ohne Stromsparmodus, und Modelle, die mehr als 16 GB Speicher brauchen, fehlen. Es läuft immer nur ein Modell mit einem Clip, nie neben einem anderen Benchmark und erst, wenn der Rechner nichts anderes tut. Nach dem Laden und drei ungemessenen Clips zum Aufwärmen folgen drei gemessene Durchgänge, und jeder Clip zählt mit seiner mittleren Zeit. Gemessen wird die echte Zeit von der Übergabe der Audiodatei bis zum fertigen Text, in jeder Laufzeitumgebung gleich. Fahre über einen Wert, um die mittlere Zeit für einen kurzen, mittleren und langen Clip zu sehen. So lange wartet man bei einem Diktat. Cloud-APIs werden nicht gemessen, ebenso wenig whisper.cpp und Apple Speech, die dieses Messprogramm für jeden Clip neu startet.",
  "Community results": "Ergebnisse der Community",
  "Anyone can measure a Windows or Linux computer and <link>send the result</link>. These devices carry the mark Community, the others are measured by TypeWhisper. A model appears on a community device from three submissions on, with the middle value of each number. Submissions count together when the system, the processor and its number of threads are the same.":
    "Jeder kann einen Computer mit Windows oder Linux messen und <link>das Ergebnis einsenden</link>. Diese Geräte tragen die Kennzeichnung Community, die anderen hat TypeWhisper gemessen. Ein Modell erscheint auf einem Community-Gerät ab drei Einsendungen, jeweils mit dem mittleren Wert. Einsendungen zählen zusammen, wenn System, Prozessor und Zahl der Threads gleich sind.",
  "They hold speed, wait, memory and heat only. A check compares the model files, the texts and the times before we take one. Error rates are always the ones we measured with the same model files.":
    "Sie enthalten nur Tempo, Wartezeit, Speicher und Wärme. Bevor wir eine Einsendung übernehmen, vergleicht eine Prüfung Modelldateien, Texte und Zeiten. Die Fehlerraten sind immer die, die wir mit denselben Modelldateien gemessen haben.",
  "Price": "Preis",
  "<strong>$/audio h</strong> is the list price of a cloud API per hour of audio, pay as you go, from the provider's price page; the model page links it. Prices in euros are converted at {rate} per euro. Where a provider bills differently, hover the price: realtime APIs that bill the time a session is open, Groq's 10 s minimum per request, promotional prices and the plan a price belongs to. Local models run on your device and have no price per hour.":
    "<strong>$/Audio-h</strong> ist der Listenpreis einer Cloud-API pro Audiostunde bei Abrechnung nach Verbrauch, von der Preisseite des Anbieters. Die Modellseite verlinkt sie. Europreise sind mit {rate} pro Euro umgerechnet. Rechnet ein Anbieter anders ab, steht es beim Darüberfahren am Preis: Echtzeit-APIs, die die Dauer der offenen Sitzung berechnen, das Minimum von 10 s pro Anfrage bei Groq, Aktionspreise und der Tarif, zu dem ein Preis gehört. Lokale Modelle laufen auf deinem Gerät und haben keinen Stundenpreis.",
  "Prices change more often than scores. Each one carries the month it was read, so check the price page before you budget with it.":
    "Preise ändern sich öfter als Messwerte. Bei jedem steht der Monat, in dem wir ihn abgelesen haben. Sieh also auf der Preisseite nach, bevor du damit planst.",
  "Runs and transcripts": "Durchläufe und Transkripte",
  "Some models ran every clip three times, most once. Scores average all runs; the transcript explorers show the first run. Transcript marks compare words after lowercasing and removing punctuation, so they can flag a few differences the normalized WER forgives.":
    "Einige Modelle haben jeden Clip dreimal verarbeitet, die meisten einmal. Die Werte sind Mittelwerte aller Durchläufe, die Transkripte stammen aus dem ersten. Die Markierungen vergleichen Wörter in Kleinschreibung und ohne Satzzeichen und können deshalb ein paar Unterschiede zeigen, die die normalisierte WER verzeiht.",
  "Model facts (maker, size, license, TypeWhisper status) are maintained by hand. Models added to the benchmark later appear automatically, with a name derived from their id until someone describes them.":
    "Angaben zu den Modellen (Hersteller, Größe, Lizenz, Status in TypeWhisper) pflegen wir von Hand. Später hinzugefügte Modelle erscheinen automatisch, mit einem aus der ID abgeleiteten Namen, bis sie jemand beschreibt.",
  "Share links": "Links teilen",
  "Every view lives in the address bar, so copying the address shares exactly what you see. Model ids are <code>provider:model</code>, as in the result file names (<code2>fluidaudio_parakeet-ultra.json</code2> → <code3>fluidaudio:parakeet-ultra</code3>). Unknown values fall back to the defaults, and a model id that is not in the data is skipped with a note.":
    "Jede Ansicht steht in der Adresszeile. Wer die Adresse kopiert, teilt genau das, was zu sehen ist. Modell-IDs sind <code>anbieter:modell</code>, wie in den Namen der Ergebnisdateien (<code2>fluidaudio_parakeet-ultra.json</code2> → <code3>fluidaudio:parakeet-ultra</code3>). Unbekannte Werte fallen auf die Voreinstellung zurück, und eine Modell-ID ohne Daten wird mit einem Hinweis übersprungen.",
  "Parameter": "Parameter",
  "Values": "Werte",
  "Default": "Voreinstellung",
  "Data": "Daten",
  "Raw results: one JSON file per model in <a>visualizer/public/data/results</a>. Suites and references: <a2>bench/tests</a2>. The pull requests describe each run in detail.":
    "Rohdaten: eine JSON-Datei pro Modell in <a>visualizer/public/data/results</a>. Testreihen und Referenztexte: <a2>bench/tests</a2>. Die Pull Requests beschreiben jeden Durchlauf im Detail.",
  "TypeWhisper's local defaults": "Die lokalen Voreinstellungen von TypeWhisper",
  "The default model of the Parakeet, Cohere and Granite plugins":
    "Das Standardmodell der Plugins Parakeet, Cohere und Granite",
  "German dictation": "Diktieren auf Deutsch",
  "Parakeet Ultra, Cohere Transcribe 2, Granite 5.0 2B and Whisper large-v3-turbo on German":
    "Parakeet Ultra, Cohere Transcribe 2, Granite 5.0 2B und Whisper large-v3-turbo auf Deutsch",
  "Parakeet family": "Die Parakeet-Familie",
  "v2, v3, Ultra and Fluid Speech Mini on FluidAudio": "v2, v3, Ultra und Fluid Speech Mini auf FluidAudio",
  "Whisper sizes": "Die Whisper-Größen",
  "tiny to large-v3 through whisper.cpp": "tiny bis large-v3 mit whisper.cpp",
  "Cloud APIs": "Cloud-APIs",
  "OpenAI and Groq against the best local engine": "OpenAI und Groq gegen die beste lokale Engine",
  "GigaAM v3 with punctuation against Parakeet, Whisper and GPT-4o":
    "GigaAM v3 mit Satzzeichen gegen Parakeet, Whisper und GPT-4o",
  "Put two to six models side by side.": "Zwei bis sechs Modelle nebeneinander.",
  "Pick models here or tick them in the leaderboard. The page address keeps the selection, so you can send the comparison as a link.":
    "Wähle Modelle hier aus oder hake sie in der Rangliste an. Die Auswahl steht in der Adresse, du kannst den Vergleich also als Link verschicken.",
  "Or start from a common question": "Oder beginne mit einer häufigen Frage",
  "Headline metrics of the compared models": "Wichtigste Werte der verglichenen Modelle",
  "Metric": "Messwert",
  "best": "bester Wert",
  "real recordings": "echte Aufnahmen",
  "synthetic": "synthetisch",
  "diagnostic": "Diagnose",
  "Group by": "Gruppieren nach",
  "By suite": "Nach Testreihe",
  "By category": "Nach Kategorie",
  "WER, lower is better. Shading: points behind the best of these models{scale}0 → 10+":
    "WER, niedriger ist besser. Färbung: Punkte Abstand zum besten dieser Modelle{scale}0 → 10+",
  "WER per suite": "WER pro Testreihe",
  "WER per category": "WER pro Kategorie",
  "Best of all": "Bestes Modell insgesamt",
  " · not run on {names}, so not directly comparable":
    " · nicht gelaufen: {names}, deshalb nicht direkt vergleichbar",
  "accented speech included": "Sprache mit Akzent einbezogen",
  "Copy link to this comparison": "Link zu diesem Vergleich kopieren",
  "Compared models": "Verglichene Modelle",
  "Order by": "Sortieren nach",
  "Headline numbers": "Wichtigste Werte",
  "Blue bold is the best of these models. Below each other value: how far it is from the best.":
    "Blau und fett ist das beste dieser Modelle. Unter jedem anderen Wert steht der Abstand zum besten.",
  "At a glance": "Auf einen Blick",
  "Same order in every chart, so a model keeps its row.":
    "In jedem Diagramm dieselbe Reihenfolge, jedes Modell behält also seine Zeile.",
  "not trained for this language": "nicht für diese Sprache trainiert",
  "not run on {names}": "nicht gelaufen: {names}",
  "None of these models ran it.": "Keines dieser Modelle ist damit gelaufen.",
  "Where they differ": "Wo sie sich unterscheiden",
  "WER per suite or category. Click a suite for every model's result on it.":
    "WER pro Testreihe oder Kategorie. Ein Klick auf eine Testreihe zeigt die Ergebnisse aller Modelle.",
  "Same clip, every transcript": "Derselbe Clip, alle Transkripte",
  "The reference, then what each model wrote. Clip ids are links you can share.":
    "Erst die Referenz, dann der Text jedes Modells. Die Clip-IDs sind Links zum Teilen.",
  "No suite in this scope has results for these models.":
    "Für diese Modelle hat keine Testreihe der Auswahl Ergebnisse.",
  "In TypeWhisper": "In TypeWhisper",
  "Engine": "Engine",
  "Diarization error rate: missed speech + false alarm + speaker confusion, over reference speech":
    "Fehlerrate der Sprechererkennung (DER): verpasste Sprache + Fehlalarm + verwechselte Sprecher, geteilt durch die Sprache der Referenz",
  "Reference speech the engine gave to the wrong person":
    "Sprache, die die Engine der falschen Person zugeordnet hat",
  "Confusion": "Verwechselt",
  "Reference speech the engine did not mark as speech":
    "Sprache, die die Engine nicht als Sprache erkannt hat",
  "Missed": "Verpasst",
  "Speech the engine marked where nobody spoke":
    "Stellen, an denen die Engine Sprache markiert hat, obwohl niemand sprach",
  "False alarm": "Fehlalarm",
  "DER without 0.25 s on each side of every reference boundary":
    "DER ohne 0,25 s auf beiden Seiten jeder Grenze in der Referenz",
  "DER ±0.25 s": "DER ±0,25 s",
  "Files whose number of speakers the engine got exactly right":
    "Dateien, bei denen die Engine die Zahl der Sprecher genau getroffen hat",
  "Speaker count": "Sprecherzahl",
  "Audio seconds per second of processing on the machine below; compare within one machine. Cloud APIs: from starting the upload to the result":
    "Audiosekunden pro Sekunde Verarbeitung auf dem genannten Rechner. Nur innerhalb eines Rechners vergleichen. Cloud-APIs: vom Beginn des Uploads bis zum Ergebnis",
  "Pay-as-you-go list price per audio hour with speaker labels, at the time of the run":
    "Listenpreis pro Audiostunde mit Sprecherzuordnung bei Abrechnung nach Verbrauch, zum Zeitpunkt der Messung",
  "Price/h": "Preis/h",
  "Machine": "Rechner",
  "{failed} failed": "{failed} fehlgeschlagen",
  "File": "Datei",
  "{minutes} min · {count} speakers · {language}": "{minutes} min · {count} Sprecher · {language}",
  "failed": "fehlgeschlagen",
  "Speakers found / in the reference": "Sprecher gefunden / in der Referenz",
  "{found}/{reference} spk": "{found}/{reference} Spr.",
  "AMI reference": "AMI-Referenz",
  "Platform": "Plattform",
  "All": "Alle",
  "Loading diarization results": "Ergebnisse der Sprechererkennung werden geladen",
  "Could not load the diarization results: {error}":
    "Die Ergebnisse der Sprechererkennung konnten nicht geladen werden: {error}",
  "Scored against the {name} reference: {about}": "Verglichen mit der Referenz „{name}“: {about}",
  "Per file": "Pro Datei",
  "DER per file, best value highlighted; below it the speakers found and in the reference.":
    "DER pro Datei, der beste Wert ist hervorgehoben. Darunter die gefundenen Sprecher und die Zahl in der Referenz.",
  "No diarization results for this selection yet.": "Für diese Auswahl gibt es noch keine Ergebnisse.",
  "Who spoke when.": "Wer hat wann gesprochen?",
  "Diarization engines that TypeWhisper ships or could ship, on macOS, Windows and iOS, and speech-to-text APIs with speaker labels, run over the same meetings and conversations and scored by the same code. Speaker confusion matters most for a transcript: it is the speech given to the wrong person.":
    "Engines zur Sprechererkennung auf macOS, Windows und iOS, die TypeWhisper anbietet oder anbieten könnte, und Speech-to-Text-APIs mit Sprecherzuordnung. Alle verarbeiten dieselben Besprechungen und Gespräche und werden mit demselben Code bewertet. Für ein Transkript zählen verwechselte Sprecher am meisten, denn das ist Text, der bei der falschen Person landet.",
  "DER as in pyannote.metrics: overlapping speech counts, only the annotated region (UEM) of an AMI meeting is scored, speakers are mapped one to one for the most shared time. A group pools its files: summed error time over summed reference speech. A failed file counts as all speech missed.":
    "DER wie in pyannote.metrics: Überlappende Sprache zählt, von einer AMI-Besprechung wird nur der annotierte Bereich (UEM) gewertet, und Sprecher werden eins zu eins nach der längsten gemeinsamen Zeit zugeordnet. Eine Gruppe fasst ihre Dateien zusammen: Summe der Fehlerzeit durch Summe der Sprache in der Referenz. Eine fehlgeschlagene Datei zählt als vollständig verpasst.",
  "AMI has two reference conventions, and an engine trained on one scores better on it, so both are shown. Speed is audio seconds per second of processing on that platform's machine and only compares engines on one machine.":
    "Für AMI gibt es zwei Arten von Referenzen. Eine Engine schneidet mit der besser ab, auf die sie trainiert ist, deshalb zeigen wir beide. Das Tempo ist Audiosekunden pro Sekunde Verarbeitung auf dem Rechner der jeweiligen Plattform und vergleicht nur Engines auf demselben Rechner.",
  "Cloud APIs get the 16 kHz WAV with speaker labels turned on and no speaker count. Their turns join one speaker's consecutive words across pauses of up to 0.5 s. An API gives each moment to one speaker and leaves out words it cannot make out: on the table microphone against the forced-alignment reference, 16 to 24% of the speech counts as missed for the APIs and 5 to 14% for the local engines, which mark regions. Compare the APIs with the local engines by speaker confusion rather than DER. They run the table microphone and the synthetic conversations, not the headset mix. Their speed runs from starting the upload to the result, and the price is the pay-as-you-go list price with speaker labels at the time of the run.":
    "Cloud-APIs bekommen die WAV-Datei mit 16 kHz, mit eingeschalteter Sprecherzuordnung und ohne Angabe der Sprecherzahl. Ihre Redebeiträge fassen aufeinanderfolgende Wörter eines Sprechers über Pausen von bis zu 0,5 s zusammen. Eine API ordnet jeden Moment genau einem Sprecher zu und lässt Wörter weg, die sie nicht versteht. Beim Tischmikrofon mit der automatisch ausgerichteten Referenz gelten deshalb bei den APIs 16 bis 24 % der Sprache als verpasst, bei den lokalen Engines, die Bereiche markieren, 5 bis 14 %. Vergleiche APIs und lokale Engines besser nach verwechselten Sprechern als nach DER. Die APIs verarbeiten das Tischmikrofon und die synthetischen Gespräche, nicht die Headset-Mischung. Ihr Tempo reicht vom Beginn des Uploads bis zum Ergebnis, und der Preis ist der Listenpreis mit Sprecherzuordnung zum Zeitpunkt der Messung.",
  "The set, the hypothesis files of every platform and the scorer are in <a>bench/diarization</a>.":
    "Die Testdaten, die Ergebnisdateien jeder Plattform und das Bewertungsprogramm liegen in <a>bench/diarization</a>.",
  "Time per clip comes from the accuracy runs and is measured inside each runtime: the FluidAudio and MLX workers time the model call, whisper.cpp starts whisper-cli for every clip, and CrispASR and the cloud APIs include an HTTP round trip (cloud: over the internet). Read those gaps as rough orders of magnitude. The Speed columns are the controlled comparison: local models only, timed one at a time on the same Mac mini (Speed M5) and, where measured, on a MacBook Pro with an M1 Pro (Speed M1).":
    "Die Zeit pro Clip stammt aus den Genauigkeitsmessungen und wird innerhalb der jeweiligen Laufzeitumgebung gemessen: FluidAudio und MLX messen den Modellaufruf, whisper.cpp startet whisper-cli für jeden Clip, und bei CrispASR und den Cloud-APIs ist eine HTTP-Anfrage enthalten (bei der Cloud über das Internet). Lies diese Abstände als grobe Größenordnung. Die Tempo-Spalten sind der kontrollierte Vergleich: nur lokale Modelle, einzeln gemessen auf demselben Mac mini (Tempo M5) und, soweit gemessen, auf einem MacBook Pro mit M1 Pro (Tempo M1).",
  "Measured by {people} on computers with this processor ({device}), on the processor alone. Each value is the middle one. The wait is for one 10 s clip with the model loaded.":
    "Gemessen von {people} auf Computern mit diesem Prozessor ({device}), nur auf dem Prozessor. Jeder Wert ist der mittlere. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "Measured on one computer, the {device}, on its processor alone, without the graphics card. Another computer gives other times. The wait is for one 10 s clip with the model loaded.":
    "Gemessen auf einem einzelnen Computer ({device}), nur auf dem Prozessor, ohne die Grafikkarte. Ein anderer Computer liefert andere Zeiten. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "Measured on one computer, the {device}, on its graphics card. Another computer gives other times. The wait is for one 10 s clip with the model loaded.":
    "Gemessen auf einem einzelnen Computer ({device}), auf der Grafikkarte. Ein anderer Computer liefert andere Zeiten. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "Measured on one computer, the {device}. Another computer gives other times. The wait is for one 10 s clip with the model loaded.":
    "Gemessen auf einem einzelnen Computer ({device}). Ein anderer Computer liefert andere Zeiten. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "Measured on one phone, the {device}, charging by cable, with the measuring app open. Each model runs on the CPU, the GPU or through Core ML, as named in its row. Another phone gives other times. The wait is for one 10 s clip with the model loaded.":
    "Gemessen auf einem einzelnen Smartphone ({device}), am Ladekabel und mit geöffneter Mess-App. Jedes Modell läuft auf der CPU, der GPU oder über Core ML, wie in seiner Zeile angegeben. Ein anderes Smartphone liefert andere Zeiten. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "Measured on one phone, the {device}, on its CPU with the screen off and the phone on its charger. Another phone gives other times. The wait is for one 10 s clip with the model loaded.":
    "Gemessen auf einem einzelnen Smartphone ({device}), auf der CPU, mit ausgeschaltetem Bildschirm und am Ladegerät. Ein anderes Smartphone liefert andere Zeiten. Die Wartezeit gilt für einen 10-s-Clip bei geladenem Modell.",
  "1 model has no values from this computer: {cloud} are cloud APIs, {local} were not measured on it.":
    "1 Modell hat keine Werte von diesem Computer: {cloud} davon Cloud-APIs, {local} dort nicht gemessen.",
  "{count} models have no values from this computer: {cloud} are cloud APIs, {local} were not measured on it.":
    "{count} Modelle haben keine Werte von diesem Computer: {cloud} davon Cloud-APIs, {local} dort nicht gemessen.",
  "1 model has no phone values: {cloud} are cloud APIs, {local} were not measured on it.":
    "1 Modell hat keine Smartphone-Werte: {cloud} davon Cloud-APIs, {local} dort nicht gemessen.",
  "{count} models have no phone values: {cloud} are cloud APIs, {local} were not measured on it.":
    "{count} Modelle haben keine Smartphone-Werte: {cloud} davon Cloud-APIs, {local} dort nicht gemessen.",
  "No error rates on this computer yet for {languages}, so their columns are left out.":
    "Auf diesem Computer gibt es noch keine Fehlerraten für {languages}, deshalb fehlen diese Spalten.",
  "No error rates on this computer yet for {languages}, so its column is left out.":
    "Auf diesem Computer gibt es noch keine Fehlerraten für {languages}, deshalb fehlt diese Spalte.",
  "No error rates on this phone yet for {languages}, so their columns are left out.":
    "Auf diesem Smartphone gibt es noch keine Fehlerraten für {languages}, deshalb fehlen diese Spalten.",
  "No error rates on this phone yet for {languages}, so its column is left out.":
    "Auf diesem Smartphone gibt es noch keine Fehlerraten für {languages}, deshalb fehlt diese Spalte.",
  "Speed, wait and memory come from people who measured their own computer, and each value is the middle one of at least three submissions. The error rates are ours: every submission uses the same model files.":
    "Tempo, Wartezeit und Speicher stammen von Leuten, die ihren eigenen Computer gemessen haben. Jeder Wert ist der mittlere aus mindestens drei Einsendungen. Die Fehlerraten sind unsere: Jede Einsendung nutzt dieselben Modelldateien.",
  "– : the model does not support the language. “not yet”: supported, but not measured so far.":
    "– : Das Modell unterstützt die Sprache nicht. „noch nicht“: unterstützt, aber bisher nicht gemessen.",
  "* Ran on fewer of the suites in scope, so the value is not directly comparable.":
    "* Weniger der ausgewählten Testreihen gelaufen, der Wert ist deshalb nicht direkt vergleichbar.",
  "Show them on the Mac": "Auf dem Mac ansehen",
  "Speed, wait and memory are from this computer, measured on the processor only.":
    "Tempo, Wartezeit und Speicher stammen von diesem Computer, nur auf dem Prozessor gemessen.",
  "Speed, wait and memory are from this computer, measured on the graphics card.":
    "Tempo, Wartezeit und Speicher stammen von diesem Computer, auf der Grafikkarte gemessen.",
  "Speed, wait and memory are from this computer.":
    "Tempo, Wartezeit und Speicher stammen von diesem Computer.",
  "The error rates are from our other runs of the same models.":
    "Die Fehlerraten stammen aus unseren anderen Durchläufen derselben Modelle.",
  "GPU memory is the graphics card's alone.": "GPU-Speicher ist nur der Speicher der Grafikkarte.",
  "Memory leaves out model files that a runtime maps instead of loading, as CrispASR does.":
    "Beim Speicher fehlen Modelldateien, die eine Laufzeitumgebung einblendet statt lädt, wie es CrispASR macht.",
  "Error rate computed on the phone. Without the icon it is the Mac's: a sample on the phone gave nearly the same texts. Speed, wait and memory are always the phone's.":
    "Fehlerrate auf dem Smartphone berechnet. Ohne das Symbol ist es der Wert vom Mac: Eine Stichprobe auf dem Smartphone ergab fast dieselben Texte. Tempo, Wartezeit und Speicher stammen immer vom Smartphone.",
  "– : the model does not support the language. “not yet”: supported, but not measured on the phone so far.":
    "– : Das Modell unterstützt die Sprache nicht. „noch nicht“: unterstützt, aber bisher nicht auf dem Smartphone gemessen.",
  "“differs”: in a sample of 20 to 30 clips, the error rate here is more than 0.5 points away from our full benchmark on the same clips. Left the rate here, right the full benchmark's.":
    "„weicht ab“: In einer Stichprobe aus 20 bis 30 Clips liegt die Fehlerrate hier mehr als 0,5 Punkte neben unserem großen Benchmark bei denselben Clips. Links steht der Wert von hier, rechts der aus dem großen Benchmark.",
  "“sample only”: the error rates are close, but the model file is another one, so the full benchmark's error rate is not shown as its own.":
    "„Stichprobe“: Die Fehlerraten liegen nah beieinander, aber die Modelldatei ist eine andere. Deshalb gilt die Fehlerrate aus dem großen Benchmark hier nicht als eigener Wert des Modells.",
  "Memory is counted differently on iPhones and Android phones, so compare it only between models on one phone.":
    "Speicher wird auf iPhones und Android-Smartphones unterschiedlich gezählt. Vergleiche ihn nur zwischen Modellen auf demselben Smartphone.",
  "Here it is all memory iOS counts for the app, with what the GPU and the Neural Engine use.":
    "Hier ist es der gesamte Speicher, den iOS für die App zählt, mit allem, was GPU und Neural Engine nutzen.",
  "Here it is the memory of the model and its runtime without the mapped model file.":
    "Hier ist es der Speicher von Modell und Laufzeitumgebung ohne die eingeblendete Modelldatei.",
  "Core ML models take longer at their first use after installing, when iOS prepares them: {min} to {max} s here. “After idle” is without that.":
    "Core-ML-Modelle brauchen bei der ersten Nutzung nach der Installation länger, weil iOS sie vorbereitet: hier {min} bis {max} s. „Nach Leerlauf“ enthält das nicht.",
  "TypeWhisper for iOS can have other versions of these runtimes, and so other times.":
    "TypeWhisper für iOS kann andere Versionen dieser Laufzeitumgebungen enthalten und damit andere Zeiten haben.",
  "Speech-to-text benchmark": "Speech-to-Text-Benchmark",
  "Speech models, measured for dictation.": "Speech-to-Text-Modelle, fürs Diktieren gemessen.",
  "{modelCount} models on the same {clipCount} clips in {languages}: word errors, punctuation, numbers, speed and the price of the cloud APIs. Open any model or suite to read the transcripts behind the scores.":
    "{modelCount} Modelle mit denselben {clipCount} Clips auf {languages}: Wortfehler, Satzzeichen, Zahlen, Tempo und der Preis der Cloud-APIs. Öffne ein Modell oder eine Testreihe, um die Transkripte hinter den Werten zu lesen.",
  "Latest run {date}": "Letzter Durchlauf {date}",
  "Raw results on GitHub": "Rohdaten auf GitHub",
  "Most accurate per language": "Genaueste Modelle pro Sprache",
  "Lowest WER": "Niedrigste WER",
  "No model matches these filters.": "Kein Modell passt zu diesen Filtern.",
  "Clear the search or pick another runtime or TypeWhisper filter.":
    "Leere die Suche oder wähle einen anderen Filter.",
  "Accuracy and speed": "Genauigkeit und Tempo",
  "Each dot is a model. Blue dots are engines TypeWhisper ships; the line joins the models that nothing beats on both accuracy and speed.":
    "Jeder Punkt ist ein Modell. Blaue Punkte sind Engines, die TypeWhisper anbietet. Die Linie verbindet die Modelle, die keines bei Genauigkeit und Tempo zugleich schlägt.",
  "WER{lang} against the wait for a 10 s clip": "WER{lang} und Wartezeit bei einem 10-s-Clip",
  "WER{lang} against time per clip": "WER{lang} und Zeit pro Clip",
  "Bottom left is better: fewer errors, less time.": "Unten links ist besser: weniger Fehler, weniger Zeit.",
  "Other model": "Anderes Modell",
  "Fewer suites": "Weniger Testreihen",
  "Picked": "Ausgewählt",
  "wait for a 10 s clip": "Wartezeit, 10-s-Clip",
  "ms per clip": "ms pro Clip",
  "local": "lokal",
  "log scale": "log.",
  "WER in {lang} against the wait for a 10 s clip for {count} models":
    "WER für {lang} und Wartezeit bei einem 10-s-Clip für {count} Modelle",
  "WER in {lang} against milliseconds per clip for {count} models":
    "WER für {lang} und Millisekunden pro Clip für {count} Modelle",
  "No WER suites in this scope.": "In dieser Auswahl gibt es keine Testreihen mit WER.",
  "Ranked by": "Sortiert nach",
  "Models ranked by {label}": "Modelle nach {label} sortiert",
  "* Ran on fewer of these suites, so not directly comparable. ":
    "* Weniger dieser Testreihen gelaufen, nicht direkt vergleichbar. ",
  "Faded: not trained for this language.": "Blass: nicht für diese Sprache trainiert.",
  "{models} on {device}": "{models} auf {device}",
  "the iPhone": "dem iPhone",
  "the Android phone": "dem Android-Smartphone",
  "the Mac": "dem Mac",
  "Measured on the processor, without the graphics card": "Auf dem Prozessor gemessen, ohne die Grafikkarte",
  "CPU only": "Nur CPU",
  "Measured on the graphics card with CUDA": "Auf der Grafikkarte mit CUDA gemessen",
  "Sort by any column. Tick models to compare them side by side. Blue bold marks the best value in a column.":
    "Sortiere nach jeder Spalte. Hake Modelle an, um sie nebeneinander zu vergleichen. Blau und fett ist der beste Wert einer Spalte.",
  "Speech-to-text models sorted by {label}": "Speech-to-Text-Modelle, sortiert nach {label}",
  "* Ran on fewer of the suites in scope than other models, so the value is not directly comparable.":
    "* Weniger der ausgewählten Testreihen gelaufen als bei anderen Modellen, der Wert ist deshalb nicht direkt vergleichbar.",
  "Grey values: the model is not trained for that language. – : skipped (language not supported) or not run.":
    "Graue Werte: Das Modell ist nicht für diese Sprache trainiert. – : übersprungen (Sprache nicht unterstützt) oder nicht gelaufen.",
  "$/audio h: list price per hour of audio of the cloud APIs, from their price pages; hover a price for the billing details. Local models run on your device and have no price per hour.":
    "$/Audio-h: Listenpreis der Cloud-APIs pro Audiostunde, von ihren Preisseiten. Fahre über einen Preis, um die Abrechnung zu sehen. Lokale Modelle laufen auf deinem Gerät und haben keinen Stundenpreis.",
  "No list price": "Kein Listenpreis",
  "Free": "Kostenlos",
  "{price} per audio hour": "{price} pro Audiostunde",
  "Price list, {asOf}": "Preisliste, {asOf}",
  "No results for {id}.": "Keine Ergebnisse für {id}.",
  "No results for this model.": "Keine Ergebnisse für dieses Modell.",
  "The link may name a model that was renamed or not benchmarked yet.":
    "Vielleicht nennt der Link ein Modell, das umbenannt oder noch nicht gemessen wurde.",
  "See all models": "Alle Modelle ansehen",
  "No description yet: this model's result file is new. Name and maker are derived from its id.":
    "Noch keine Beschreibung: Die Ergebnisdatei dieses Modells ist neu. Name und Hersteller sind aus der ID abgeleitet.",
  "last run {lastRun}": "letzter Durchlauf {lastRun}",
  "Remove from comparison": "Aus dem Vergleich entfernen",
  "Add to comparison": "Zum Vergleich hinzufügen",
  "Plugin: {plugin}": "Plugin: {plugin}",
  "#{rank} of {of}": "Platz {rank} von {of}",
  "not ranked: ran on fewer suites": "ohne Platz: weniger Testreihen gelaufen",
  "not supported": "nicht unterstützt",
  "not measured": "nicht gemessen",
  "local models only": "nur lokale Modelle",
  "not run": "nicht gelaufen",
  "Accuracy ranks count only the models with results on every suite of that column; * marks a value from fewer suites. Speed ranks (ms/clip, RTF) use the suites each model ran. WER uses the {suites}, {accented}.":
    "Bei der Genauigkeit zählen für den Platz nur Modelle mit Ergebnissen in allen Testreihen der Spalte. * steht für einen Wert aus weniger Testreihen. Beim Tempo (ms/Clip, RTF) zählen die Testreihen, die das jeweilige Modell durchlaufen hat. Die WER nutzt die {suites}, {accented}.",
  "Strongest relative to the field": "Am stärksten gegenüber den anderen",
  "Weakest relative to the field": "Am schwächsten gegenüber den anderen",
  "{wer} WER · #{rank} of {of} · field median {median}":
    "{wer} WER · Platz {rank} von {of} · Median aller Modelle {median}",
  "Nothing stands out.": "Nichts Auffälliges.",
  "Model facts": "Angaben zum Modell",
  "Made by": "Hersteller",
  "Parameters": "Parameter",
  "Download": "Download",
  "Precision": "Genauigkeit der Gewichte",
  "License": "Lizenz",
  "Languages": "Sprachen",
  "Runtime in this benchmark": "Laufzeitumgebung in diesem Benchmark",
  "Runs per clip": "Durchläufe pro Clip",
  "Raw results (JSON)": "Rohdaten (JSON)",
  "Every suite": "Alle Testreihen",
  "The bar spans the field from best to worst model, the tick marks the median, the dot is this model. Lower is better.":
    "Der Balken reicht vom besten bis zum schlechtesten Modell, der Strich markiert den Median, der Punkt ist dieses Modell. Niedriger ist besser.",
  "{name} on every suite": "{name} in allen Testreihen",
  "Against the field": "Gegenüber den anderen",
  "Rank": "Platz",
  "Punctuation, formatting or Digits, where the suite scores them":
    "Satzzeichen, Formatierung oder Ziffern, wo die Testreihe sie wertet",
  "Extra": "Zusätzlich",
  "Clips": "Clips",
  " · diagnostic": " · Diagnose",
  "{ok} ok · {err} errors · {skip} skipped": "{ok} ok · {err} Fehler · {skip} übersprungen",
  "skipped": "übersprungen",
  " +{err} err": " +{err} Fehler",
  "Grey rows are outside the current filters (tier, category, audio or accented speech).":
    "Graue Zeilen liegen außerhalb der aktuellen Filter (Stufe, Kategorie, Audio oder Akzent).",
  "Transcripts": "Transkripte",
  "The reference and what this model wrote, clip by clip.":
    "Die Referenz und der Text dieses Modells, Clip für Clip.",
  "No transcripts for this model.": "Für dieses Modell gibt es keine Transkripte.",
  "Every model in the benchmark.": "Alle Modelle im Benchmark.",
  "{count} models from {size} makers; {engines} of them ship in TypeWhisper. The same weights can appear more than once, in different runtimes or precisions.":
    "{count} Modelle von {size} Herstellern, {engines} davon gibt es in TypeWhisper. Dieselben Gewichte können mehrfach vorkommen, in verschiedenen Laufzeitumgebungen oder Genauigkeiten.",
  "Benchmarked models": "Gemessene Modelle",
  "Size": "Größe",
  "Runtime here": "Laufzeitumgebung hier",
  "{plugin} plugin": "Plugin {plugin}",
  "Copied": "Kopiert",
  "Copy commands": "Befehle kopieren",
  "How fast is your computer?": "Wie schnell ist dein Computer?",
  "Measure local speech models on your Windows or Linux computer. You get your own numbers, and you can add them to this benchmark.":
    "Miss lokale Speech-to-Text-Modelle auf deinem Computer mit Windows oder Linux. Du bekommst deine eigenen Zahlen und kannst sie diesem Benchmark hinzufügen.",
  "Get it": "Herunterladen",
  "Needs <a>Git</a> and <a2>Node.js</a2> 22 or later. Fetches about 30 MB.":
    "Du brauchst <a>Git</a> und <a2>Node.js</a2> ab Version 22. Lädt etwa 30 MB.",
  "If PowerShell says that running scripts is disabled, write <code>npm.cmd</code> instead of <code2>npm</code2> or use the Command Prompt.":
    "Meldet PowerShell, dass Skripte deaktiviert sind, schreibe <code>npm.cmd</code> statt <code2>npm</code2> oder nutze die Eingabeaufforderung.",
  "Measure, 10 to 20 minutes": "Messen, 10 bis 20 Minuten",
  "Plug the computer in, close other programs, above all browsers, and leave it alone. Downloads about 1 GB of models first.":
    "Schließe den Computer ans Stromnetz an, beende andere Programme, vor allem Browser, und lass ihn in Ruhe. Zuerst werden etwa 1 GB Modelle geladen.",
  "Send the file, if you like": "Die Datei einsenden, wenn du magst",
  "The command writes one file to <code>bench/community/results/</code> and sends nothing. To submit it, open the GitHub link the command ends with, paste the content of the file and choose <strong>Propose changes</strong>.":
    "Der Befehl schreibt eine Datei nach <code>bench/community/results/</code> und verschickt nichts. Zum Einsenden öffnest du den GitHub-Link, mit dem der Befehl endet, fügst den Inhalt der Datei ein und wählst <strong>Propose changes</strong>.",
  "GitHub makes a pull request of it under your account name and a check compares it with our runs. You publish the measurements under <a>CC BY 4.0</a>.":
    "GitHub macht daraus einen Pull Request unter deinem Kontonamen, und eine Prüfung vergleicht ihn mit unseren Durchläufen. Du veröffentlichst die Messwerte unter <a>CC BY 4.0</a>.",
  "On your first pull request here, the check waits until one of us starts it. If something does not work, <a>open an issue on GitHub</a>.":
    "Bei deinem ersten Pull Request hier wartet die Prüfung, bis jemand von uns sie startet. Wenn etwas nicht klappt, <a>eröffne ein Issue auf GitHub</a>.",
  "This is all you send": "Mehr sendest du nicht",
  "No name, computer name, serial number, path or recording of yours.":
    "Keinen Namen, Computernamen, keine Seriennummer, keinen Pfad und keine Aufnahme von dir.",
  "Three submissions put a processor on the leaderboard":
    "Drei Einsendungen bringen einen Prozessor in die Rangliste",
  "It shows the middle value of each number and says who measured: {community} or {typewhisper}. The error rates stay the ones we measured.":
    "Sie zeigt jeweils den mittleren Wert und wer gemessen hat: {community} oder {typewhisper}. Die Fehlerraten bleiben die von uns gemessenen.",
  "{submissions} of 3": "{submissions} von 3",
  "Word error rate on this suite, normalized. Lower is better.":
    "Wortfehlerrate in dieser Testreihe, normalisiert. Niedriger ist besser.",
  "Character error rate on this suite. Lower is better.":
    "Zeichenfehlerrate in dieser Testreihe. Niedriger ist besser.",
  "Punctuation score on this suite. Higher is better.":
    "Wertung der Satzzeichen in dieser Testreihe. Höher ist besser.",
  "Formatting score on this suite. Higher is better.":
    "Wertung der Formatierung in dieser Testreihe. Höher ist besser.",
  "Share of clips whose numbers all appear exactly as in the reference. Higher is better.":
    "Anteil der Clips, in denen alle Zahlen genau wie in der Referenz stehen. Höher ist besser.",
  "Share of the clips' key terms (drugs and diagnoses, or legal terms and norm citations) that the transcript spells correctly. Higher is better.":
    "Anteil der Fachbegriffe eines Clips (Medikamente und Diagnosen oder Rechtsbegriffe und Normzitate), die das Transkript richtig schreibt. Höher ist besser.",
  "Mean time per clip on this suite, measured inside each runtime. Lower is better.":
    "Mittlere Zeit pro Clip in dieser Testreihe, innerhalb der jeweiligen Laufzeitumgebung gemessen. Niedriger ist besser.",
  "Processing time divided by audio length on this suite. Lower is better.":
    "Verarbeitungszeit geteilt durch Audiolänge in dieser Testreihe. Niedriger ist besser.",
  "Hardest first": "Schwierigste zuerst",
  "Only the 1 picked model": "Nur das ausgewählte Modell",
  "Only the {count} picked models": "Nur die {count} ausgewählten Modelle",
  "{perfect} of {count} models perfect · median WER {median} · worst {worst}":
    "{perfect} von {count} Modellen fehlerfrei · mittlere WER {median} · schlechteste {worst}",
  "No transcripts": "Keine Transkripte",
  "No suite {id}.": "Keine Testreihe {id}.",
  "No suite picked.": "Keine Testreihe ausgewählt.",
  "See all suites": "Alle Testreihen ansehen",
  "core": "Haupttestreihe",
  "synthetic (TTS, some with mixed-in noise)": "synthetisch (TTS, teils mit beigemischten Geräuschen)",
  ", {skipped} skipped": ", {skipped} übersprungen",
  "The references of this suite do not match its audio (see PR #6): every model scores about 90% WER. The leaderboard leaves this suite out unless you include it.":
    "Die Referenztexte dieser Testreihe passen nicht zu den Aufnahmen (siehe PR #6): Jedes Modell kommt auf etwa 90 % WER. Die Rangliste lässt diese Testreihe weg, solange du sie nicht einbeziehst.",
  "Ranking": "Rangfolge",
  "Models ranked by {label} on {name}": "Modelle nach {label} sortiert, {name}",
  "All results": "Alle Ergebnisse",
  "Speed here is this suite's clips only.": "Das Tempo gilt hier nur für die Clips dieser Testreihe.",
  "Results on {name}": "Ergebnisse: {name}",
  "Open a clip to read every model's transcript, best first.":
    "Öffne einen Clip, um die Transkripte aller Modelle zu lesen, die besten zuerst.",
  "What the models were tested on.": "Womit die Modelle getestet wurden.",
  "{count} suites, {clips} clips. Core suites make up the leaderboard; diagnostic suites probe hard cases such as code dictation and language switching.":
    "{count} Testreihen, {clips} Clips. Die Haupttestreihen bilden die Rangliste. Die Diagnosetestreihen prüfen schwierige Fälle wie diktierten Code und Sprachwechsel.",
  "Median WER": "Median der WER",
  " · references mismatched": " · Referenztexte passen nicht",
  "Switch to dark theme": "Dunkles Design",
  "Switch to light theme": "Helles Design",
  "clip": "Clip",
  "clips": "Clips",
  "model": "Modell",
  "models": "Modelle",
  "result": "Ergebnis",
  "results": "Ergebnisse",
  "error": "Fehler",
  "errors": "Fehler",
  "result file": "Ergebnisdatei",
  "result files": "Ergebnisdateien",
  "person": "Person",
  "people": "Personen",
};

export const de: Messages = { ...deData, ...ui };
export const deUi = ui;
