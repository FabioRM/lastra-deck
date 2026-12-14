using System;
using System.Text;
using System.Threading;
using System.Speech.Recognition;

class LastraVoice {
    static int Main(string[] args) {
        try {
            if (args.Length!=2) return 1;
            var language=args[0];
            var inputs=Console.ReadLine();
            if (inputs==null) return 1;
            string[] phrases=Encoding.UTF8.GetString(Convert.FromBase64String(inputs)).Split('|');
            foreach (var recognizer in SpeechRecognitionEngine.InstalledRecognizers()) {
                if (recognizer.Culture.TwoLetterISOLanguageName!=language) continue;
                using (var engine=new SpeechRecognitionEngine(recognizer)) {
                    var builder=new GrammarBuilder();
                    builder.Culture=recognizer.Culture;
                    builder.Append(new Choices(phrases));
                    engine.LoadGrammar(new Grammar(builder));
                    if (args[1]=="check") { Console.WriteLine("available");return 0; }
                    if (args[1]!="hold" || Console.ReadLine()!="start") return 1;
                    using (var deadline=new Timer(_=>Environment.Exit(1),null,8000,Timeout.Infinite)) {
                        engine.SetInputToDefaultAudioDevice();
                        Console.WriteLine("listening");
                        var result=engine.Recognize(TimeSpan.FromSeconds(6));
                        engine.SetInputToNull();
                        if (result!=null && result.Confidence>=0.76) Console.WriteLine(Array.IndexOf(phrases,result.Text));
                    }
                }
                return 0;
            }
            Console.WriteLine("missing");
        } catch (Exception error) {
            if (args.Length==2 && args[1]=="check") Console.Error.WriteLine(error.GetType().Name+" "+error.Message);
            return 1;
        }
        return 0;
    }
}
