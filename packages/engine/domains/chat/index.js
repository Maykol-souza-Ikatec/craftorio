// @ts-check
// The chat module's public entry (#176): what other modules may use of packages/engine/domains/chat/.
// A file outside the module requires this entry, never one of the module's files (scripts/layers.js, the
// deep-import rule). Each export is read from its file when it is first used, so requiring the entry loads no
// more than the old deep require did (the speech and microphone files stay unloaded for the chats). Its types
// are the implementation's (typeof import), the module's contract.

module.exports = {
  /**
   * The agent chats' turns in flight, their progress items and their cancel.
   * @returns {typeof import('./chat-progress').createChatTurns}
   */
  get createChatTurns() { return require('./chat-progress').createChatTurns; },
  /**
   * The progress steps a simulated chat turn shows.
   * @returns {typeof import('./chat-progress').mockSteps}
   */
  get mockSteps() { return require('./chat-progress').mockSteps; },
  /**
   * The answer's text streamed so far, without its JSON block.
   * @returns {typeof import('./chat-progress').partialText}
   */
  get partialText() { return require('./chat-progress').partialText; },
  /**
   * Asks the system for the microphone before the first recording (macOS).
   * @returns {typeof import('./mic-permission').ensureMicrophoneAccess}
   */
  get ensureMicrophoneAccess() { return require('./mic-permission').ensureMicrophoneAccess; },
  /**
   * Deletes the pasted images no prompt took.
   * @returns {typeof import('./pasted-images').clearPending}
   */
  get clearPending() { return require('./pasted-images').clearPending; },
  /**
   * Deletes one pasted image.
   * @returns {typeof import('./pasted-images').discardImage}
   */
  get discardImage() { return require('./pasted-images').discardImage; },
  /**
   * The workspace folder of the pasted images waiting for their prompt.
   * @returns {typeof import('./pasted-images').pendingDir}
   */
  get pendingDir() { return require('./pasted-images').pendingDir; },
  /**
   * Saves a pasted image in the pending folder.
   * @returns {typeof import('./pasted-images').saveImage}
   */
  get saveImage() { return require('./pasted-images').saveImage; },
  /**
   * Downloads a speech-to-text model.
   * @returns {typeof import('./speech').downloadModel}
   */
  get downloadModel() { return require('./speech').downloadModel; },
  /**
   * The speech-to-text status (CLI, models) for Settings › Voice input.
   * @returns {typeof import('./speech').status}
   */
  get status() { return require('./speech').status; },
  /**
   * Transcribes a recording with the local speech-to-text CLI.
   * @returns {typeof import('./speech').transcribe}
   */
  get transcribe() { return require('./speech').transcribe; },
};
