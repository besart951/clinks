enum LanguageModel { speech, correction }

abstract interface class LanguageModels {
  Future<bool> installed(LanguageModel model);
  Future<void> download(LanguageModel model, void Function(int) progress);
  Future<void> remove();
}

abstract interface class SpeechInput {
  Future<bool> start();
  Future<void> clear();
  Future<String> transcribe();
}

typedef VoiceTools = ({
  SpeechInput input,
  LanguageModels models,
  Future<String> Function(String) correct,
});
