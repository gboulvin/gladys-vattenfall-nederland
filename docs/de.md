# Vattenfall Nederland

Dynamische Strompreise und Kosten eines dynamischen Vattenfall-Vertrags in den Niederlanden.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **Vattenfall Nederland** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Weder Konto noch Schlüssel nötig: Die stündlichen niederländischen Marktpreise kommen von der kostenlosen EnergyZero-API (Cloud). Tragen Sie die Bedingungen Ihres Vertrags ein:

- **Lieferantenaufschlag** (EUR/kWh, ohne MwSt.): wird zum Marktpreis addiert. Entnehmen Sie ihn Ihrem Vertrag; bei einem Rabatt kann er negativ sein.
- **MwSt.** (%): in der Regel 21.
- **Niedriger Preis** und **Hoher Preis** (EUR/kWh, inkl. MwSt.): teilen die Preise in die Niveaus niedrig, normal und hoch ein.
- **Aktualisierungsintervall**: wie oft die Preise aktualisiert werden (mindestens eine Minute).

Die Schaltfläche **Preisdienst testen** prüft, ob die Preise erreichbar sind.

## Verwendung

Die Integration bietet das Gerät **Vattenfall dynamic tariff**: aktueller Preis, Preis der nächsten Viertelstunde und Tagesdurchschnitt in EUR/kWh. Fügen Sie es über den Tab Erkennung hinzu und nutzen Sie es in Dashboards, Diagrammen und Szenen.

**Dynamikvertrag.** Wählen Sie im Assistenten für Energieverträge von Gladys die Vorlage **Vattenfall Dynamikvertrag**. Ihr eigener Zähler in Gladys (P1-Leser, smarte Steckdose ...) misst den Verbrauch; die Integration bewertet jede halbe Stunde mit dem Marktpreis dieses Moments plus Aufschlag und MwSt. Die Marktpreise speisen auch den Tarifkalender `spot-nl`.

**Grenzen.** Die Integration meldet sich nicht in Ihrem Vattenfall-Konto an: Der Verbrauch stammt von Ihrem eigenen Zähler, und der abgerechnete Betrag kann leicht von der Schätzung abweichen (Fixkosten, Energiesteuer, Rundung). Die Preise des nächsten Tages erscheinen nachmittags, sobald sie veröffentlicht sind.

## Szenen und Dashboards

- Auslöser **Preisniveau geändert**: wird ausgelöst, wenn der Preis in das niedrige, normale oder hohe Niveau wechselt. Filtern Sie nach dem neuen Niveau; die Variablen sind `level`, `previous_level`, `price` und `next_price`.
- Aktion **Preise aktualisieren**: lädt die Preise sofort neu. Ausgaben: `current_price`, `level`.
- Aktion **Günstigste Stunden finden**: findet den günstigsten Block von 0,25 bis 12 Stunden ab jetzt. Ausgaben: `found`, `start_time`, `end_time`, `starts_in_minutes`, `average_price`. Praktisch, um Geschirrspüler oder Autoladung zu starten.
- Widget **Strompreis**: aktueller Preis live, Niveau, nächste Viertelstunde, günstigste zwei Stunden und eine Schaltfläche zum Aktualisieren.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/gboulvin/gladys-vattenfall-nederland/issues).
