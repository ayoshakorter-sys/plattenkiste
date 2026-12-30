# Plattenkiste

Private Web-App zum Stöbern in der eigenen Spotify-Mediathek. Ohne Abhängigkeiten und ohne Build-Schritt.

**Mac-App:** `native/build.sh` baut `Plattenkiste.app` und installiert sie nach `/Applications` (braucht nur die Command Line Tools). Nach Änderungen am Code erneut ausführen.

**Für Freunde:** [Erklärung und Anleitung](https://ayoshakorter-sys.github.io/plattenkiste/anleitung.html) (`anleitung.html`, `seite.css`). Jeder legt sich einen eigenen Spotify-Zugang an, die Schritte zeigt die App beim ersten Start (`js/einrichten.js`). Die Bilder in `bilder/` zeigen eine erfundene Mediathek.

**Neue Version veröffentlichen:** `version` und `build` in `version.json` und `CACHE` in `sw.js` hochzählen, alles committen, dann `zsh native/release.sh`. Das Skript setzt den Tag, lädt `Plattenkiste.dmg` hoch und schiebt zuletzt `main`.

**Automatische Updates:** iPhone über `sw.js`. Die Mac-App (`Update` in `native/main.swift`) sieht alle sechs Stunden in `version.json` nach, lädt geänderte Dateien des Tags, prüft sie gegen `dateien.json` und nimmt sie ab dem nächsten Start (oder nach einer halben Stunde ohne Benutzung). Meldet sich eine neue Fassung nicht, gilt wieder die mitgelieferte. `native` in `version.json` nennt den kleinsten Build der App, mit dem die Oberfläche läuft: nur erhöhen, wenn sie etwas Neues aus `main.swift` braucht. Ältere Apps zeigen dann „Version … laden“.

**Browser-Version:** Doppelklick auf `start.command`, dann http://127.0.0.1:5173/. Nicht gleichzeitig mit der Mac-App, beide nutzen Port 5173.

- `js/config.js`: Client-ID (eingebaute oder eigene), Redirect URI, Crate-Präfix. Das Client Secret gehört nirgends hinein.
- `js/spotify.js`: Login (PKCE) und Web API
- `js/library.js`: Mediathek, Cache, Crates (private Playlists mit 📦 im Namen)
- `js/genres.js`: Genres, Subgenres und Herkunft (Wikidata, MusicBrainz, Apple Musik, eigene)
- `js/stile.js`, `data/g/`: Stile je Künstler (Cumbia, Kompa, Dub Techno …) aus dem monatlichen Datensatz von Discogs (CC0, https://data.discogs.com). Halbjährlich von Hand bauen, der Aufruf steht oben in `tools/build-stile.mjs`; danach in `js/stile.js` den Namen `stile2` hochzählen, damit alle Geräte neu nachschlagen. Liegt nur im Netz, nicht in der Mac-App
- `data/nts.json`: alle Sendungen von NTS, montags mit `tools/build-nts.mjs` erneuert. Welche davon zu den eigenen Künstlern gehören, entscheidet das Gerät
- `js/player.js`: Wiedergabe (Web Playback SDK am Mac, Fernsteuerung der Spotify-App am iPhone)
- `js/import.js`: Import aus Apple Musik (Mac-App oder XML-Datei). Nachgeschlagen wird im Nummern-Verzeichnis, höchstens 20 Alben am Tag bei Spotify
- Abgleich: Alben und Playlists zählen bei Spotify getrennt. Playlists (Crates, ⭐-Listen) fragt `doSync()` höchstens alle 3 Minuten ab, im Hintergrund alle 30. Ist ihr Kontingent leer (`knapp()` in `js/spotify.js`), laufen die Alben weiter, der Verlauf wartet, und die Crate-Seite nennt den nächsten Versuch
- `js/herz.js`: Lieblingstitel sind Spotifys „Gefällt mir“ (`/me/tracks`, höchstens alle 15 Minuten, meist nur die erste Seite). Folgt außerdem allen Hauptkünstlern der Mediathek, 40 auf einmal und 200 am Tag. Wem jemand selbst entfolgt hat, steht in `lib.nicht` und bleibt draußen. Beide Vermerke für andere Geräte liegen auf der leeren Playlist `⭐ Stand`
- `js/sicherung.js`: tägliche Sicherung der Sammlung. Am Mac als Datei in `~/Library/Application Support/Plattenkiste/Sicherungen`, sonst in Dropbox oder Navidrome. Behalten werden die letzten zehn und eine je Monat. Zurückholen ergänzt nur. Beim Abmelden bleibt eine Kopie in einer eigenen Datenbank des Browsers
- `js/titelsuche.js`: Songs in der Suche, erst eigene, dann Apples Katalog
- `js/dauer.js`: Radio ohne Ende. Sind nur noch zehn Titel übrig, sucht es neue und hängt sie an die Warteschlange
- `js/smart.js`: Smarte Crates (private Playlists mit ✨, Regeln stehen in der Beschreibung)
- `js/queue.js`: eigene, sortierbare Warteschlange (am iPhone direkt die von Spotify). Wer etwas Neues startet, wird gefragt, ob sie geleert oder behalten werden soll
- `js/labels.js`: Label-Seiten und gefolgte Labels (private Playlist `⭐ Labels`)
- `js/own.js`: Besitz (Discogs, lokale Dateien, eigene Markierungen). Der Discogs-Schlüssel bleibt lokal
- `js/eigen.js`: eigene Musik als ganz normale Alben, aus Dateien am Mac und von der Synology (Navidrome, Subsonic-Schnittstelle). Kennungen `eigen-…` entstehen aus Künstler und Titel, sind also auf jedem Gerät gleich. Spotify bekommt davon nie etwas. Kommen mehr als 20 Alben auf einmal, bleiben sie „still“ (spielbar, aber nicht in der Mediathek), bis man sie aufnimmt; diese Wahl gleicht `js/wolke.js` ab. Dasselbe Album bei Spotify und als Datei führt `js/library.js` zusammen (`spotifyZu`, `dateiZu`). `nasDazu` trägt weitere Musikordner in Navidrome ein, `nasZeile` liest fehlende Angaben aus dem Pfad
- `js/ton.js`: spielt eigene Dateien, verhält sich für `js/player.js` wie ein weiteres Gerät. Gemischte Listen laufen abschnittsweise
- `js/ablage.js`: Oberfläche dazu: Hereinziehen und Einsortieren, Synology verbinden, Abgleich wählen. Kopieren und Etiketten schreiben macht `Import`/`Label` in `native/main.swift`, Originale bleiben unberührt. „Angaben ändern …“ (`Import.change`) schreibt Etiketten neu und verschiebt nur in Ordnern, die die App selbst angelegt hat. Den Musikordner der Synology verbindet `Share` über NetFS, Login und Auswahl zeigt macOS. Ausgeliefert werden Dateien nur unter `/e/<Schlüssel der Sitzung>/`
- `js/wolke.js`: Abgleich über den App-Ordner in Dropbox oder private Playlists in Navidrome. Fünf Texte (`merkzettel`, `listen`, `verlauf`, `tempo`, `neuheiten`), je Eintrag gilt die jüngste Änderung. In Dropbox schützt `rev` vor gleichzeitigem Schreiben, bei Navidrome eine eigene Kennung mit Gegenlesen. Der öffentliche App key steht in `js/config.js` (`DROPBOX`), ein Secret gibt es nicht
- `sw.js`: hält die App auf dem Gerät vor. Bei jeder Veröffentlichung `CACHE` hochzählen, `node tools/check-sw.mjs` prüft die Dateiliste
- `js/catalog.js`: Alben, Künstler, Titellisten und Suche aus offenen Quellen. Spotify wird beim Stöbern nicht gefragt, nur zum Abspielen und Speichern
- `js/apple.js`: Suche, Diskografien und Titellisten aus Apples offenem Katalog
- `js/shard.js`: Aufteilung des eigenen Katalogs auf Dateien
- `data/k/`: eigener Katalog mit Titellisten, Genres und Spotify-Nummern der 70.000 meistgehörten Alben, gebaut mit `tools/build-albums.mjs` und danach `tools/build-catalog.mjs` (Daten: MusicBrainz und ListenBrainz)
- `data/s/` und `js/nummern.js`: Verzeichnis „Künstler und Album → Spotify-Nummer“, damit die App Spotify nicht durchsuchen muss. Baut GitHub mit `.github/workflows/nummern.yml` aus dem MusicBrainz-Abzug (CC0) und [Playlist2vec: Spotify Million Playlist Dataset](https://zenodo.org/records/5002584) (CC BY 4.0, umgeformt und gekürzt). Liegt nur im Netz, nicht in der Mac-App
- `data/w/`, `js/essential.js`, `js/rank.js`: „Wichtige Alben“ eines Künstlers nach Bewertungen (MusicBrainz) und Hörerzahlen (ListenBrainz), gebaut mit `tools/build-wichtig.mjs`
- Doppelte Alben: `twin()` in `js/shard.js` erkennt dasselbe Album in anderer Ausgabe, `shelf()` in `js/library.js` zeigt davon eins. `mineOf()` findet zu jedem Album das eigene, daher kommt der Haken auf dem Cover (`hab()` in `js/app.js`). Er fehlt auf Seiten, die nur Eigenes zeigen
- `js/radio.js`: Titel- und Künstler-Radio über ListenBrainz, ohne Spotify-Anfragen
- `js/beliebt.js`: „Beliebte Titel“ auf Künstlerseiten (Reihenfolge von Apples Katalog, eine Woche gemerkt), „Von dir“ aus dem eigenen Verlauf und Spotifys Lieblingstiteln (eine Anfrage am Tag), dazu die kleinen Balken auf Albumseiten (Hörer je Titel, ListenBrainz)
- `js/explore.js`: Genre-Seiten zum Reinhören, Stammbaum, ähnliche Genres
- `js/odd.js`: schräge Genres mit je einem Satz, für die Seite „Genres“
- `js/mbrainz.js`: eine Schlange für alle Anfragen an MusicBrainz (höchstens eine pro Sekunde, Sichtbares zuerst, bei überlasteter Suche kurz Pause)
- `js/bio.js`: Infoblock auf Künstlerseiten (Wikidata, Wikipedia, MusicBrainz), zwei Monate zwischengespeichert
- `data/genres.json`: fertiger Genre-Katalog, gebaut mit `node tools/build-genres.mjs` (Daten: Wikidata, CC0; Texte: Wikipedia, CC BY-SA 4.0, Quelle je Genre verlinkt)
- `data/albums.json`: wichtige Alben je Genre, gebaut mit `tools/build-albums.mjs` (Aufruf steht oben in der Datei). Genre-Stimmen: MusicBrainz (CC BY-NC-SA 3.0), Hörerzahlen: ListenBrainz, Bekanntheit: Wikidata (CC0)
- `js/home.js`, `js/history.js`: Startseite mit Vorschlägen (ListenBrainz, Albumkatalog) und Wiedergabeverlauf (lokal, ergänzt um die letzten 50 Titel von Spotify)
- `js/weiter.js`, `js/stand.js`: „Weiterhören“, angefangene Alben aus dem gemeinsamen Verlauf. Die Regeln stehen oben in `js/stand.js`, Titellisten kommen nie von Spotify
- `js/startseite.js`: „Startseite anpassen“ (`#/start`), Reihenfolge und Auswahl je Gerät: immer, im täglichen Wechsel (drei am Tag) oder aus. Ab Werk immer da ist, was in `FEST` steht. Neue Bereiche kommen in `js/app.js` in die Liste `HOME`, sie erscheinen überall an ihrer Standardstelle
- `js/swipe.js`: Wischgesten auf dem iPhone (zurück, Warteschlange, Player)
- `js/finger.js`: A–Z-Leiste zum Drüberziehen sowie Zeit- und Lautstärkebalken im Player, die man überall anfassen kann (auch bei quer gehaltenem iPhone)
- `js/farbe.js`: dunkle Hauptfarbe aus dem Cover, färbt den Player und den Streifen mit der Uhrzeit
- `js/verlauf.js`: ein Verlauf für alle Geräte über die private Playlist `⭐ Verlauf`; Zeiten werden aus dem Eintragezeitpunkt und den Längen zurückgerechnet
- `tools/build-logos.mjs` (`logos.yml`): kleine Label-Logos nach `data/logo` (Quelle: Wikimedia Commons, der Platz der Originaldatei steht in `data/l`, Feld 2) und Zeichen der Label-Websites (Feld 12)
- `js/hochkant.js`: Ein iPhone zeigt immer die Hochkant-Ansicht. Liegt es quer, dreht `data-dreh` (`style.css`) die Seite zurück, mit den Maßen von hochkant
- Offline: die Crate `📦 Offline`. Die App lädt keine Musik, das darf nur Spotify. Der Nutzer stellt diese Playlist einmal in der Spotify-App auf „Herunterladen“
- `js/discover.js`: Neuerscheinungen und Playlist-Vorschläge (ListenBrainz)
- `js/neu.js`: Punkt bei Künstlern und Labels für Neues, das noch nicht geöffnet, gehört oder gespeichert wurde, und die Zahl an den Neuerscheinungen
- `js/press.js`, `data/reviews.json`: besprochene Alben mit Bewertung, kurzem Anreißer und Link (Pitchfork, Musikexpress, The Needle Drop, Mixmag, Resident Advisor, Bandcamp Daily, ByteFM), gebaut mit `node tools/build-reviews.mjs`
- `js/lists.js`, `data/listen.json`: „Best of“-Listen des Jahres (Pitchfork, Bandcamp Daily, Resident Advisor, Musikexpress, Mixmag, The Needle Drop) und „Songs des Jahres“ (Musikexpress, Mixmag), sichtbar vom 15. November bis 15. Januar, gebaut mit `tools/build-lists.mjs`
- `js/stoebern.js`: Kiste durchblättern, Zeitmaschine, Dir fehlt, Mitwirkende, KEXP, Songtexte, Rückblick, „Noch hören“ (Crate `📦 Noch hören`)
- `js/credits.js` (Mitwirkende und Samples, MusicBrainz), `js/lyrics.js` (Songtexte, LRCLIB), `js/kexp.js` (Radio-Playlist, KEXP), `js/needle.js` (Reinhören)
- Radio: `js/sender.js` (Senderliste `data/sender.json`, gemerkte Sender in der Playlist `⭐ Radio`, weltweite Suche, laufender Titel), `js/nts.js` (NTS-Archiv), `js/funk.js` (Ton: Live über ein eigenes Tonelement, Archiv über den eingebetteten SoundCloud-Player), `js/funkhaus.js` (Seiten), `js/titelfund.js` (Radiotitel auf Spotify finden). Die Liste entsteht mit `node tools/build-sender.mjs <radios.json>` aus „Worldwide Radios“ und nimmt nur Sender auf, die wirklich Ton liefern
- Wunschliste (`#/wish`, `wishView()` in `js/app.js`, `wish()` in `js/own.js`): liegt bei Discogs, die App legt die verbreitetste passende Vinyl-Pressung darauf. HHV wird nur verlinkt, der Shop wehrt automatische Abfragen ab
- `js/laeden.js`: Links zur Suche von Plattenläden für Neuware (Albumseite, „Kaufen“)
- `js/vinyl.js`: Vinyl-Pressungen und Preise von Discogs, nur mit eigenem Discogs-Schlüssel, nicht dauerhaft gespeichert
- Künstler: gleicher Name in der Mediathek gilt als ein Künstler, auch wenn Spotify zwei Nummern führt (`folk()` in `js/library.js`). „Aus Mediathek entfernen“ nimmt alle Alben, das Folgen und den Stern weg; zum Entfolgen braucht die Anmeldung `user-follow-modify`
- `js/keller.js`: Seiten „Platten scannen“ (Strichcode oder Katalognummer, zeigt ob die Platte in Sammlung und Mediathek ist, trägt sie mit einem Tipp in beides ein; Nummern liest `js/lesen.js` mit Tesseract aus `lib/ocr`, Apache-2.0, lädt erst beim ersten Scan), Preisalarm, Wert, Ungehört und Künstler-Netz. Dazu gehören `js/barcode.js` (eigener Strichcode-Leser, Kamera nur im Browser und auf dem iPhone), `js/alarm.js` (Preisalarm und Wert) und `js/netz.js` (Verbindungen aus MusicBrainz)
- `js/labels.js`, `data/l/`: Label-Seiten. Nummer, Logo, Gründung und Links stehen im eigenen Verzeichnis (Wikidata, `node tools/build-labels.mjs`, jeden Montag neu), deshalb braucht die App die Suche von MusicBrainz kaum noch
- `js/labeltipps.js`, `data/labeltipps.json`: „Kennst du schon?“, unabhängige Labels passend zur eigenen Musik. Die Auswahl steht in `tools/labeltipps.txt`, gerechnet wird nur auf dem Gerät
- `js/leute.js`: Produzenten und Musikern folgen, ihre neuen Alben erscheinen unter „Neuerscheinungen“
- `js/merk.js`: kleine Listen, die über Spotify abgeglichen werden (private leere Playlists `⭐ Leute` und `⭐ Preisalarm`, der Inhalt steht in der Beschreibung)
- Seitenmenü: `NAV` und `DIG` in `js/app.js`, verwandte Seiten sind Reiter (`GROUPS`)
- `js/grob.js`: grobe Genres (Ambient, Folk, Indie …) für den Filter oben rechts bei Künstlern und Alben
- Lautstärke: `volume()` in `js/player.js` regelt dieses Gerät oder das gewählte Spotify-Connect-Gerät
- `js/concerts.js`, `js/acts.js`, `data/gigs.json`: Konzerte in Berlin aus den Programmen der Clubs (`tools/klubs.mjs`), Clubnächte mit Line-up (`tools/nacht.mjs`, Einträge mit `c: 1`), von Digital in Berlin, visitBerlin, POP Frontal, Radar, Siegessäule und MusicBrainz (`node tools/build-gigs.mjs`), mit eigenem Schlüssel auch aus Ticketmaster. Fällt eine Quelle aus, bleibt ihr letzter Stand. Der Vergleich mit den eigenen Künstlern läuft nur auf dem Gerät
- `js/geschmack.js`: Konzertvorschläge für Start und „Für dich“. Ähnliche Künstler (ListenBrainz) und eigene Genres gegen das Programm gehalten, kleine Läden zuerst, einmal am Tag neu. Gezeigt wird nur, wozu Bild und Musik gefunden sind
- `js/vorhoeren.js`, `data/hoeren.json`: „Vorhören“ auf der Konzertseite, ein Titel von jeder Band im gewählten Zeitraum. Die Titel sucht `tools/gig-tracks.mjs` (eigener Katalog, MusicBrainz, ListenBrainz), täglich nach den Konzerten
- `js/hoerprobe.js`, `js/messen.js`: Tempo und Tonart für Titel, die ReccoBeats nicht kennt. Lädt Apples Hörprobe (30 Sekunden), rechnet im Worker und behält nur das Ergebnis. Gegen 121 bekannte Titel geprüft (29.12.2026): Tempo so gut wie ReccoBeats (41 zu 43 von 51, verglichen mit Deezer), Tonart in 46 von 121 gleich, in 78 gleich oder benachbart
- `js/tempo.js`, `js/dj.js`: Tempo und Tonart (Quelle: ReccoBeats, 40 Titel je Anfrage, wird auf dem Gerät gemerkt), Seite „Auflegen“ (`#/dj`), „Passt dazu“ (`#/dj/mix/<Titel>`) und das Sortieren von Playlists nach Tempo oder Tonart
- `js/laender.js`, `data/land/`: Alben nach Land und Jahrzehnt, gebaut mit `tools/build-laender.mjs` aus dem Katalog (Herkunft: MusicBrainz, Wikidata)
- `js/booking.js`, `data/booking.json`: welche Booking-Agentur einen Künstler vertritt, gelesen aus den öffentlichen Künstlerlisten der Agenturen in `tools/agenturen.txt` (`node tools/build-booking.mjs`, einmal in der Woche über `.github/workflows/booking.yml`). Veröffentlicht werden nur Künstler, die ohnehin im Verzeichnis stehen, und allgemeine Adressen. Eigene Einträge bleiben auf dem Gerät und im Backup
- `.github/workflows/taeglich.yml`: holt Kritiken, Bestenlisten und Konzerte zweimal am Tag neu
- `js/tv.js`: gibt die eigenen Künstler an WatchLog auf dem Fernseher weiter (Reiter „Musik“), nur Mac-App
- `js/notes.js`: Notizen, nur lokal
- `js/app.js`: Oberfläche
- `native/main.swift`: Fenster, lokaler Server, Zugriff auf Apple Musik

Favoriten liegen in Spotify als private Playlists `⭐ Lieblingskünstler` und `⭐ Lieblingsalben` (Lieblingstitel seit 4.0 als „Gefällt mir“, `⭐ Lieblingstitel` bleibt als alter Stand liegen), Preisalarme als `⭐ Preisalarm`, gefolgte Mitwirkende als `⭐ Leute`, Bewertungen als `⭐ Bewertungen` (ein Titel pro Album, so oft wie Sterne). Nicht umbenennen.

**iPhone:** Die App liegt auf GitHub Pages. Jeder Push auf `main` aktualisiert sie. Die Adresse muss im Spotify Dashboard als Redirect URI stehen. Auf dem Server liegt nur der Code, alle persönlichen Daten bleiben auf dem Gerät und bei Spotify.

Bilder: `sw.js` hält bis zu 2.500 Cover auf dem Gerät. Seiten werden mit `morph` (`js/util.js`) aktualisiert, damit Unverändertes stehen bleibt.
