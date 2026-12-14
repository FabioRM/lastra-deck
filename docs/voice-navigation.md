# Voice navigation

Add **Voice navigation** to a page or the persistent bar. Select English or Italian to match an installed Windows desktop speech recognizer. The selected engine is independent of the interface language. The widget reports a missing language when Windows cannot supply it.

Hold **Hold to speak** and wait for **Listening…**. Say one phrase and keep holding until it appears. Release and check the displayed command. Choose **Run** within seven seconds to apply it. Letting go before a match cancels recognition. A tap without a match never triggers an action.

| English | Italiano |
| --- | --- |
| Show keys | Mostra tasti |
| Show dashboard | Mostra riepilogo |
| Show statistics | Mostra statistiche |
| Show feeds | Mostra notizie |
| Show aquarium | Mostra acquario |
| Show production | Mostra produzione |
| Show apps | Mostra applicazioni |
| Show emoji | Mostra emoji |
| Next page | Pagina successiva |
| Previous page | Pagina precedente |
| First page | Prima pagina |
| Key one through Key six | Tasto uno fino a Tasto sei |

The key numbers count visible key buttons in deck order. The widget shows the matched label. A key with a confirmation prompt still opens that prompt. Use the original touchscreen control for hold-to-confirm keys and keys with separate release actions. Navigation to hidden views is unavailable. A changed page, sheet, profile revision or view invalidates the selection.

The Windows helper uses a fixed local grammar with [System.Speech](https://learn.microsoft.com/en-us/dotnet/api/system.speech.recognition.speechrecognitionengine.recognize?view=netframework-4.8.1) and the [default audio input](https://learn.microsoft.com/en-us/dotnet/api/system.speech.recognition.speechrecognitionengine.setinputtodefaultaudiodevice?view=netframework-4.8.1). Lastra does not change Windows mute, save audio, send recordings or accept free-form text. The helper exits after one match, release, cancellation or a hard time limit. There is no background listening.
