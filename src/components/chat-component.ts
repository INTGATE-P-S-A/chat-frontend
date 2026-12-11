/* eslint-disable unicorn/template-indent */
import { LitElement } from 'lit';
import DOMPurify from 'dompurify';
import { customElement, property, query, state } from 'lit/decorators.js';

declare global {
  interface Window {
    rws_currentUser: IRWSUser | null;
  }
}

import {
  chatHttpOptions,
  globalConfig as mainConfig,
  teaserListTexts as configTeaserListTexts,
  requestOptions,
} from '../config/global-config.js';
import { chatStyle } from '../styles/chat-component.js';
import { chatEntryToString, newListWithEntryAtIndex, addIconSheet, injectCSS } from '../utils/index.js';

import './link-icon.js';
import './chat-stage.js';
import './loading-indicator.js';
import './voice-input-button.js';
import './teaser-list-component.js';
import './document-previewer.js';
import './tab-component.js';
import './citation-list.js';
import './chat-thread-component.js';
import './chat-action-button.js';

import { ChatController } from './chat-controller.js';
import { StylesHelper } from '../helpers/StylesHelper.js';
import { InitMsgHelper } from '../helpers/InitMsgHelper.js';
import { EventsHelper } from '../helpers/EventsHelper.js';
import { RenderHelper } from '../helpers/RenderHelper.js';
import { SubmitHelper } from '../helpers/SubmitHelper.js';
import { ThreadHelper } from '../helpers/ThreadHelper.js';
import { HandlerHelper } from '../helpers/HandlerHelper.js';
import { FilesHelper } from '../helpers/FilesHelper.js';
import { KeyboardShortcutsHelper } from '../helpers/KeyboardShortcutsHelper.js';
import { bufferTyping, createCustomTyper, CustomTyper } from '../utils/bufferTyping.js';
import { ChatThreadComponent } from './chat-thread-component.js';

let teaserListTexts = configTeaserListTexts;
let globalConfig = mainConfig;

const DEFAULT_CHAT_SETTINGS: IChatSettings = {
  imageModel: 'stableDiffusionXL',
  videoModel: null,
  voice: null,
  chatLearning: false,
  enableAIAssistant: true,
  temperature: 0.7,
  maxTokens: null,
  extendedContext: false,
  thinking: true
}

@customElement('chat-component')
export class ChatComponent extends LitElement {
  @property({ type: String, attribute: 'data-input-position' })
  inputPosition = 'sticky';

  @property({ type: String, attribute: 'data-interaction-model' })
  interactionModel: 'ask' | 'chat' = 'chat';

  @property({ type: String, attribute: 'data-api-url' })
  apiUrl = chatHttpOptions.url;

  @property({ type: String, attribute: 'data-inject-css' })
  injectCss: string = '';

  @property({ type: String, attribute: 'data-custom-branding', converter: (value) => value?.toLowerCase() === 'true' })
  isCustomBranding: boolean = globalConfig.IS_CUSTOM_BRANDING;

  @property({ type: String, attribute: 'data-use-stream', converter: (value) => value?.toLowerCase() === 'true' })
  useStream: boolean = chatHttpOptions.stream;

  @property({ type: String, attribute: 'data-overrides', converter: (value) => JSON.parse(value || '{}') })
  overrides: RequestOverrides = {};

  @property({ type: String, attribute: 'data-custom-styles', converter: (value) => JSON.parse(value || '{}') })
  customStyles: any = {};

  @property({ type: String, attribute: 'data-custom-headers', converter: (value) => JSON.parse(value || '{}') })
  customHeaders: Record<string, string> = {};

  @property({ type: String, attribute: 'data-custom-teasers', converter: (value) => JSON.parse(value || '{}') })
  customTeasers: Record<string, string> = {};

  @property({ type: String, attribute: 'data-custom-config', converter: (value) => JSON.parse(value || '{}') })
  customConfig: Record<string, string> = {};

  @property({ type: Boolean, attribute: 'data-hide-delete-button', converter: (value) => value === 'true' })
  hideDeleteButton: Boolean = false;

  @property({ type: Boolean, attribute: 'data-text-typing', converter: (value) => value === 'true' })
  dynamicTextTyping: Boolean = false;

  @property({
    type: String, attribute: 'data-selected-model', converter: (value) => {
      try {
        return value ? JSON.parse(value) : null;
      } catch {
        return null;
      }
    }
  })
  externalSelectedModel: any = null;

  @property({
    type: String, attribute: 'data-selected-avatar', converter: (value) => {
      try {
        return value ? JSON.parse(value) : null;
      } catch {
        return null;
      }
    }
  })
  externalSelectedAvatar: any = null;

  @property({ type: String, attribute: 'data-ai-provider' })
  externalAiProvider: string = '';

  @property({ type: String, attribute: 'data-initial-messages', converter: (value) => JSON.parse(value || '[]') })
  initialMessages: ChatThreadEntry[] = [];

  @property({ type: Boolean, attribute: 'data-websocket', converter: (value) => value === 'true' })
  useWebSocket: boolean = false;

  @property({ type: String, attribute: 'data-websocket-events', converter: (value) => JSON.parse(value || '{}') })
  websocketEvents: { start?: string; chunk?: string; end?: string; sendMessage?: string } = {};

  @property({ type: String })
  currentQuestion = '';

  @property({ type: Boolean, attribute: 'fullscreen', converter: (value) => value === 'true' })
  fullscreen: boolean = true;

  @property({ type: Boolean, attribute: 'data-web-search', converter: (value) => value === 'true' })
  dataWebSearch: boolean = false;

  @property({ type: Boolean, attribute: 'data-can-talk', converter: (value) => value === 'true' })
  dataCanTalk: boolean = false;

  @property({ type: Boolean, attribute: 'data-deep-search', converter: (value) => value === 'true' })
  dataDeepSearch: boolean = false;

  @property({ type: Boolean, attribute: 'compact', converter: (value) => value === 'true' })
  compact: boolean = false;

  @property({ type: Boolean, attribute: 'mini', converter: (value) => value === 'true' })
  mini: boolean = false;

  @query('#question-input')
  questionInput!: HTMLTextAreaElement;

  @query('#ai-assist-component')
  aiAssist?: IRWSAiAssistComponent; 

  @query('#prompt-autocomplete-component')
  autocompleteTriggers!: IRWSAutocompleteTriggerComponent;

  @query('#prompt-slots')
  promptSlots!: { value: IPromptSlotsContent | null } & HTMLElement;

  @state()
  activeAssist: IActiveAssist | null = null;

  @state()
  isDisabled = false;

  @state()
  isTalking: 0 | 1 | 2 = 0;

  // Id of a non-streamed (simulated) message currently being read aloud.
  // Used so the talking indicator can attach to it.
  @state()
  speakingMessageId: string | null = null;

  @state()
  upperLoader = false;

  @state()
  currentQuestionHidden = false;

  @state()
  isChatStarted = false;

  @state()
  isResetInput = false;

  @state()
  autoTalkEnabled = false;

  @state()
  webSearchEnabled = false;

  @state()
  deepSearchEnabled = false;

  @state()
  advancedPromptingEnabled = false;

  @state()
  isFullscreen = false;

  @state()
  showControls = true;

  @state()
  liveChatOn = false;

  @state()
  showSettings = false;

  chatController = new ChatController(this);

  // Live voice-chat answer streaming: chunks are appended straight into the
  // rendered entry's innerHTML (bypassing Lit re-renders). The Lit message
  // state is only updated with the final content when the stream finishes.
  private liveStreamChunkHandler: ((event: Event) => void) | null = null;

  // Per-message HTML tag buffer state for the live text stream. Streamed
  // chunks contain enchantment HTML (<p>, <h3>, <li class="...">...) and tags
  // are frequently split across chunk boundaries - a raw innerHTML append
  // would render partial tags as literal text. Complete tags are stripped
  // (block boundaries become spaces) and partial trailing tags are buffered
  // until the next chunk completes them.
  private liveStreamTextStates = new Map<string, { inTag: boolean }>();

  // Messages whose live stream already received content (rws_stream) chunks.
  // The reasoning viewer collapses once when the first content chunk arrives
  // (the reasoning phase is over); the user can still reopen it afterwards.
  private liveStreamContentStarted = new Set<string>();

  @state()
  showCode: { code: string, id: string, language: string, preview?: boolean, ended?: boolean } | null = null;

  @state()
  docPreview: { id: string } | null = null;

  @state()
  isDefaultPromptsEnabled: boolean = globalConfig.IS_DEFAULT_PROMPTS_ENABLED && !this.isChatStarted;

  @state()
  selectedCitation: Citation | undefined = undefined;

  @state()
  selectedChatEntry: ChatThreadEntry | undefined = undefined;

  @state()
  isShowingProgress = false;

  @state()
  progressPercentage = 0;

  @state()
  progressMessage = '';

  @state()
  progressStage = '';

  @state()
  chatSettings: IChatSettings = DEFAULT_CHAT_SETTINGS;

  @state()
  isAsideOpen = false;

  @state()
  promptFiles: MessageFile[] = [];

  @state()
  isDragOver = false;

  @state()
  isMobileFooterExpanded = false;

  @state()
  micInputEnabled = false;

  @state()
  enterSubmitBlocked = false;

  @state()
  currentUser: IRWSUser | null = null;

  @state()
  currentBalance: number = 0;

  @state()
  selectedStyles: { type: string; id: string; title: string }[] = [];

  @state()
  selectedProjects: { type: string; id: string; title: string }[] = [];

  @state()
  selectedKnowledge: string[] = [];

  @state()
  fullKnowledgeIds: string[] = [];

  @property({ type: Number, attribute: 'data-convo-id' })
  convoId: number | null = null;

  chatThread: ChatThreadEntry[] = [];

  aiAssistantSignal: IExternalAssistSignal | null = null;
  creditBalanceSignal: IExternalBalanceSignal | null = null;

  appChat?: IRWSAppChatComponent;
  appChatSignal: IExternalAppChatSignal | null = null;

  private customTyper: CustomTyper | null = null;
  private lastTypingEntryId: string | null = null;
  private typerTarget: HTMLElement | null = null;
  private customTyperDoneCallback: (() => void) | null = null;
  private lastTypedFullText: string = '';
  private autoTalkStartListener: EventListener | null = null;
  private simulatedTyperAwaitingPlayback = false;
  private simulatedEntryIds = new Set<string>();
  private typingTempoDelay: number = 50;
  
  private previousGeneratingAnswer: boolean = false; // Track previous generatingAnswer state
  private isWritingSignaled = false;

  private getTypingDelay(writingSpeed?: string): number {
    switch (writingSpeed) {
      case 'fast':
        return 25;
      case 'very-fast':
        return 10;
      case 'normal':
      default:
        return 50;
    }
  }

  private emitWriting(writing: boolean): void {
    if (this.isWritingSignaled === writing) {
      return;
    }
    this.isWritingSignaled = writing;
    this.appChatSignal?.setValue({ command: writing ? 'start-write' : 'write-ended' });
  }

  private deepCloneChatThreadEntry(entry: ChatThreadEntry): ChatThreadEntry {
    if (typeof (globalThis as any).structuredClone === 'function') {
      try {
        return (globalThis as any).structuredClone(entry);
      } catch {
        // fall through to JSON clone
      }
    }
    return JSON.parse(JSON.stringify(entry));
  }

  private handleTyperDone(): void {
    if (this.customTyperDoneCallback) {
      const cb = this.customTyperDoneCallback;
      this.customTyperDoneCallback = null;
      cb();
    }
    // Do not reset typing state here; stream end is handled by willUpdate/finalizeTyping.
  }

  private finalizeTyping(finalEntry: ChatThreadEntry): void {
    if (this.lastTypingEntryId === null && !this.customTyper) {
      return;
    }
    const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent;
    if (threadsComponent) {
      threadsComponent.isTyping = false;
    }
    // Clone the final entry so a later mutation of the controller's processingMessage
    // does not wipe the persisted message in chatThread.
    const finalEntryToStore = this.deepCloneChatThreadEntry(finalEntry);
    let finalIndex = this.chatThread.findIndex((entry) => entry.id === finalEntryToStore.id);

    // If the controller recreated the processing message during the stream, the final
    // entry id may no longer match the placeholder we were typing into. Fall back to
    // the last known placeholder so we don't leave an empty indicator message behind.
    if (finalIndex === -1 && this.lastTypingEntryId) {
      const placeholderIndex = this.chatThread.findIndex((entry) => entry.id === this.lastTypingEntryId);
      const placeholderEntry = placeholderIndex > -1 ? this.chatThread[placeholderIndex] : null;
      if (placeholderEntry && placeholderEntry.text.every((t) => !t.value)) {
        finalIndex = placeholderIndex;
      }
    }

    this.chatThread =
      finalIndex > -1
        ? newListWithEntryAtIndex(this.chatThread, finalIndex, finalEntryToStore)
        : [...this.chatThread, finalEntryToStore];
    this.requestUpdate();
    if (this.autoTalkStartListener) {
      window.removeEventListener('conversation-agent:playback-started', this.autoTalkStartListener);
      this.autoTalkStartListener = null;
    }
    this.customTyper?.destroy();
    this.customTyper = null;
    this.typerTarget = null;
    this.lastTypingEntryId = null;
    this.customTyperDoneCallback = null;
    this.lastTypedFullText = '';
    this.emitWriting(false);
    this.dispatchEvent(new CustomEvent('chat:ai_message_complete', {
      detail: { simulated: false, entry: finalEntryToStore },
      bubbles: true,
      composed: true
    }));
  }

  /**
   * Clean up dynamic typing state when a stream is cancelled.
   * Preserves any text that was already typed; removes empty placeholders.
   */
  private cleanupDynamicTypingOnCancel(): void {
    this.finishSimulatedTyping();

    const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent | null;
    if (threadsComponent) {
      threadsComponent.isTyping = false;
      threadsComponent.requestUpdate();
    }

    if (this.lastTypingEntryId) {
      const idx = this.chatThread.findIndex((entry) => entry?.id === this.lastTypingEntryId);
      if (idx > -1) {
        const entry = this.chatThread[idx];
        if (entry?.text?.every((t) => !t.value)) {
          const typedText = this.customTyper?.getTypedText() || '';
          if (typedText) {
            const updatedEntry = this.deepCloneChatThreadEntry(entry);
            updatedEntry.text = updatedEntry.text.map((t) => ({ ...t, value: typedText }));
            this.chatThread = newListWithEntryAtIndex(this.chatThread, idx, updatedEntry);
          } else {
            this.chatThread = [...this.chatThread.slice(0, idx), ...this.chatThread.slice(idx + 1)];
          }
        }
      }
    }

    if (this.autoTalkStartListener) {
      window.removeEventListener('conversation-agent:playback-started', this.autoTalkStartListener);
      this.autoTalkStartListener = null;
    }
    this.customTyper?.destroy();
    this.customTyper = null;
    this.typerTarget = null;
    this.lastTypingEntryId = null;
    this.customTyperDoneCallback = null;
    this.lastTypedFullText = '';
    this.previousGeneratingAnswer = false;
    this.emitWriting(false);
  }

  static override styles = [chatStyle];

  private aiAssistInitialized = false;

  // Whole-component preparing overlay: shown while the chat is mounted with a
  // preselected avatar (chat gate flow) and the model picker has not yet
  // loaded its model/avatar lists (see the 'model-select:loaded' event).
  @state() isPreparingChat = false;
  @state() private isModelPickerLoaded = false;

  private handleModelPickerLoaded = (): void => {
    if (this.isModelPickerLoaded) {
      return;
    }

    console.log('[chat-component] model-select:loaded received - lifting preparing overlay');
    this.isModelPickerLoaded = true;
    this.updatePreparingState();
  };

  private updatePreparingState(): void {
    const hasAvatarSelection = !!(this.overrides?.avatar || this.externalSelectedAvatar);

    // No overlay when there is no externally provided avatar, when the model
    // picker is not rendered (compact mode) or once its lists are loaded.
    this.isPreparingChat = hasAvatarSelection && !this.compact && !this.isModelPickerLoaded;
  }


  override firstUpdated() {
    if (this.autocompleteTriggers) {
      this.autocompleteTriggers.bindTextarea(this.questionInput);
    }

    this.aiAssistCheck();

    this.creditBalanceSignal = (document.querySelector('default-layout') as HTMLElement & { getCreditBalanceSignal: () => IExternalBalanceSignal | null })?.getCreditBalanceSignal();

    this.creditBalanceSignal?.value$.subscribe(async (value: number | null) => {
      this.currentBalance = value || 0;

      if (this.currentUser) {
        this.currentUser.accountBalance.credits = this.currentBalance;
      }
    });

    if (this.autocompleteTriggers) {
      this.autocompleteTriggers.addEventListener('autocomplete:trigger:selected', (event) => {
        const detail = (event as CustomEvent<{ type: string; id: string; title: string }>).detail;
        if (detail.type === 'style') {
          this.selectedStyles.push({ type: detail.type, id: detail.id, title: detail.title });
        } else if (detail.type === 'project') {
          this.selectedProjects.push({ type: detail.type, id: detail.id, title: detail.title });
          // Notify knowledge picker about the selected project
          this.notifyKnowledgePickerOfProjectSelection(detail.id, detail.title);
        }
      });
    }

    // Initialize textarea auto-resize
    setTimeout(() => {
      this.autoResizeTextarea();
      this.updateAssistContext();
    }, 100);
  }

  override updated(changedProperties: Map<string | number | symbol, unknown>) {
    super.updated(changedProperties);
    this.overrideConfig();

    if (changedProperties.has('overrides') || changedProperties.has('externalSelectedAvatar') || changedProperties.has('compact')) {
      this.updatePreparingState();
    }

    if (changedProperties.has('customStyles')) {
      StylesHelper.setStyleColors(this.style, this.customStyles);
    }


    if (!this.aiAssistInitialized && this.aiAssist) {
      this.aiAssistCheck();
      this.aiAssistInitialized = true;
    }

    if (changedProperties.has('chatSettings')) {
      const oldSettings = changedProperties.get('chatSettings') as IChatSettings;
      const newSettings = this.chatSettings;

      // Check if AI Assistant was enabled (changed from disabled/undefined to enabled)
      if (!oldSettings?.enableAIAssistant && newSettings?.enableAIAssistant) {
        this.aiAssistCheck();
      }
    }

    if (changedProperties.has('initialMessages')) {
      if (this.initialMessages.length > 0) {
        // Only overwrite chatThread if there's no current conversation in progress
        // This prevents old messages from overwriting a new conversation
        if (this.chatThread.length === 0 || !this.isChatStarted) {
          this.chatThread = InitMsgHelper.fillInitMessages(this.initialMessages);
          this.isChatStarted = true;
          this.isDefaultPromptsEnabled = false;

          // Update assist context when initial messages are loaded
          this.updateAssistContext();

          // Force a re-render to ensure chat-thread-component gets updated
          this.requestUpdate();
        }
      }
      // Removed the else block that was clearing chatThread when initialMessages was empty
      // Empty initialMessages should not clear an active conversation
    }

    if (changedProperties.has('useWebSocket') || changedProperties.has('websocketEvents')) {
      this.chatController.configureWebSocket(this.useWebSocket, this.websocketEvents);
    }

    // Auto-resize textarea when component layout changes
    if (changedProperties.has('isFullscreen') || changedProperties.has('isAsideOpen')) {
      setTimeout(() => this.autoResizeTextarea(), 100);
    }

    if (changedProperties.has('compact')) {
      if (this.compact) {
        this.chatSettings = DEFAULT_CHAT_SETTINGS;
      }

    }

    // Stream text with custom typer after Lit has rendered the DOM.
    // Only type AI messages; user messages render immediately.
    if (this.dynamicTextTyping && this.chatController.processingMessage && this.chatController.generatingAnswer && !this.chatController.processingMessage.isUserMessage) {
      const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent;
      const messageArea = threadsComponent?.shadowRoot?.querySelector(`#typing-target-${this.lastTypingEntryId}`) as HTMLElement;

      if (messageArea) {
        const fullText = this.chatController.processingMessage.text[0]?.value || '';


        if (!this.customTyper) {
          messageArea.innerHTML = '';
          this.customTyper = createCustomTyper(messageArea, {
            onDone: () => this.handleTyperDone(),
            typingTempoDelay: this.typingTempoDelay,
            autoStart: !this.autoTalkEnabled,
          });
          this.typerTarget = messageArea;
          this.lastTypedFullText = '';

          if (this.autoTalkEnabled) {
            this.autoTalkStartListener = () => {
              this.customTyper?.start();
              this.autoTalkStartListener = null;
            };
            window.addEventListener('conversation-agent:playback-started', this.autoTalkStartListener, { once: true });
          }
        } else if (!this.typerTarget?.isConnected) {
          // Lit recreated the element during streaming; re-attach the
          // existing typer to the new DOM node without resetting its state.
          this.customTyper.setMessageArea(messageArea);
          this.typerTarget = messageArea;
        }

        if (fullText.length > this.lastTypedFullText.length) {
          const delta = fullText.slice(this.lastTypedFullText.length);
          this.lastTypedFullText = fullText;
          this.emitWriting(true);
          bufferTyping(this.customTyper, delta);
        } else if (fullText.length < this.lastTypedFullText.length) {
        }

        // Keep scroll pinned to bottom while typing
        threadsComponent?.ensureAutoScroll();
      }
    }
  }

  override async connectedCallback() {
    super.connectedCallback();

    console.trace('CHAT COMPONENT CONNECTED');

    // Live streaming of voice-chat answers: append text chunks directly to the
    // rendered chat entry without re-rendering the Lit thread. The final content
    // is applied to the Lit state (and re-rendered properly) when the stream ends.
    this.liveStreamChunkHandler = (event: Event) => {
      const detail = (event as CustomEvent<{ messageId: string; chunk: string; reasoning?: string; isFinal?: boolean }>).detail;

      console.log('🎯 [ChatComponent] chat:live-stream-chunk event received:', {
        messageId: detail?.messageId,
        chunkLen: detail?.chunk?.length || 0,
        reasoningLen: detail?.reasoning?.length || 0,
        isFinal: detail?.isFinal
      });

      if (!detail?.messageId || (!detail.chunk && !detail.reasoning)) {
        console.log('⏭️ [ChatComponent] Skipping live chunk (no messageId or empty chunk/reasoning)');
        return;
      }

      try {
        const threadComponent = this.renderRoot?.querySelector('chat-thread-component') as any;

        if (!threadComponent?.renderRoot) {
          console.warn('⚠️ [ChatComponent] chat-thread-component renderRoot not found for live chunk');
          return;
        }

        const entryElement = threadComponent.renderRoot.querySelector(`#chat-entry-${detail.messageId}`);

        if (!entryElement) {
          // Entry not rendered (yet) - the first chunk is rendered through initialMessages
          console.warn('⚠️ [ChatComponent] Live chunk entry element NOT FOUND in DOM:', {
            messageId: detail.messageId,
            searchedFor: `#chat-entry-${detail.messageId}`
          });
          return;
        }

        // Reasoning updates go straight into the reasoning-viewer component
        if (detail.reasoning) {
          const reasoningViewer = entryElement.querySelector(`reasoning-viewer[component-id="${detail.messageId}"]`) as any;

          if (reasoningViewer) {
            reasoningViewer.reasoningText = detail.reasoning;
            console.log('🧠 [ChatComponent] Live reasoning updated:', {
              messageId: detail.messageId,
              reasoningLen: detail.reasoning.length
            });
          } else {
            console.warn('⚠️ [ChatComponent] reasoning-viewer not found for live reasoning update:', detail.messageId);
          }
        }

        if (detail.isFinal) {
          // Stream finished - drop the tag buffer state for this message
          this.liveStreamTextStates.delete(detail.messageId);
          this.liveStreamContentStarted.delete(detail.messageId);
        }

        if (!detail.chunk) {
          return;
        }

        // The first content (rws_stream) chunk means the reasoning phase is
        // over - collapse the reasoning viewer once. Later re-opens by the user
        // are respected (the viewer is only closed a single time per message).
        if (!this.liveStreamContentStarted.has(detail.messageId)) {
          this.liveStreamContentStarted.add(detail.messageId);

          const reasoningViewer = entryElement.querySelector(`reasoning-viewer[component-id="${detail.messageId}"]`) as any;

          if (reasoningViewer && typeof reasoningViewer.close === 'function') {
            reasoningViewer.close();
            console.log('🧠 [ChatComponent] Reasoning viewer collapsed - content chunks started:', detail.messageId);
          }
        }

        const textTarget =
          entryElement.querySelector(`#chat-stream-target-${detail.messageId}`) ||
          entryElement.querySelector('.chat__txt--entry');

        if (!textTarget) {
          console.warn('⚠️ [ChatComponent] Live chunk text target NOT FOUND in entry:', detail.messageId);
          return;
        }

        // Stream PLAIN TEXT during the live phase: strip the streamed HTML
        // (complete tags removed, partial tags buffered across chunks, block
        // boundaries become spaces). The final content re-render restores the
        // fully formatted HTML, so tags are not needed while streaming.
        let tagState = this.liveStreamTextStates.get(detail.messageId);
        if (!tagState) {
          tagState = { inTag: false };
          this.liveStreamTextStates.set(detail.messageId, tagState);
        }

        const liveText = this.stripTagsForLiveStream(detail.chunk, tagState);

        if (!liveText) {
          return;
        }

        const chunkHtml = liveText
          .replace(/\n\n+/g, '<br/><br/>')
          .replace(/\n/g, ' ');

        textTarget.insertAdjacentHTML('beforeend', chunkHtml);
        threadComponent.debounceScrollIntoView?.();

        console.log('✅ [ChatComponent] Live chunk appended to entry innerHTML:', {
          messageId: detail.messageId,
          appendedLen: chunkHtml.length
        });
      } catch (error) {
        console.error('[ChatComponent] Failed to append live stream chunk:', error);
      }
    };

    window.addEventListener('chat:live-stream-chunk', this.liveStreamChunkHandler);

    await addIconSheet.bind(this)();

    console.log(this.injectCss.split(','));

    for(const cssLink of this.injectCss.split(',')){
      await injectCSS.bind(this)(cssLink);
    }

    this.chatController.setReasoningCallback((_reasoningId: string, step: string) => {
      this.chatController.addReasoningToProcessingMessage(step);
    });

    const webSearchAttr = this.getAttribute('data-web-search');
    const deepSearchAttr = this.getAttribute('data-deep-search');

    if (webSearchAttr === 'true' || this.dataWebSearch === true) {
      this.webSearchEnabled = true;
    }

    if (deepSearchAttr === 'true' || this.dataDeepSearch === true) {
      this.deepSearchEnabled = true;
    }

    EventsHelper.listenToEvents.bind(this)();

    // The model picker (simple-model-select) loads its model/avatar lists
    // asynchronously. When the chat is mounted with a preselected avatar
    // (e.g. the chat gate flow), cover the whole component with a loader
    // until the picker reports its data loaded - otherwise the picker would
    // show the placeholder instead of the proper avatar while loading.
    this.addEventListener('model-select:loaded', this.handleModelPickerLoaded);
    this.updatePreparingState();

    const savedChatSettings = localStorage.getItem('ai.chatSettings');

    if (savedChatSettings) {
      this.chatSettings = JSON.parse(savedChatSettings);
    }

    EventsHelper.listenForFullScreenEvents.bind(this)();

    this.overrideConfig();

    // Sync external model data on first load
    // Handle window resize to recalculate textarea height
    this.boundHandleResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.boundHandleResize);

    // Listen for autocomplete state change events
    this.addEventListener('autocomplete:state:change', this.handleAutocompleteStateChange.bind(this));

    // Initialize keyboard shortcuts
    KeyboardShortcutsHelper.initializeShortcuts.bind(this)();

    // Listen for keyboard shortcut events
    this.addEventListener('keyboard:web-search-toggle', this.handleWebSearchToggle.bind(this) as EventListener);
    this.addEventListener('keyboard:advanced-prompts-toggle', this.handleAdvancedPromptsToggle.bind(this) as EventListener);

    // Listen for knowledge picker selection changes
    this.addEventListener('knowledge:selection:changed', this.handleKnowledgeSelectionChanged.bind(this) as EventListener);

    if(this.mini){
      this.autoTalkEnabled = false;
    }else{
      if(localStorage.getItem('chat:autoTalkEnabled') === 'ON'){
        this.autoTalkEnabled = true;
      } else {
        this.autoTalkEnabled = false;
      }
    }    

    
    this.appChat = (this.shadowRoot?.host.parentElement?.getRootNode() as any)?.host as IRWSAppChatComponent;

    this.appChatSignal = this.appChat?.getExternalSignal() || null;      

    if(this.appChatSignal){
      this.appChatSignal?.value$.subscribe((value) => {
        if(value?.command === 'start-talk'){        
          this.toggleTalk(2);
        } else if(value?.command === 'stop-talk'){          
          this.toggleTalk(0);
        } else if(value?.command === 'stop-all'){          
          this.customTyper?.finish();
          this.emitWriting(false);
          this.toggleTalk(0);
        } else if(value?.command === 'pause-talk'){
          this.customTyper?.pause();
        } else if(value?.command === 'resume-talk'){
          this.customTyper?.resume();
        } else if(value?.command === 'setup-chat'){
          const typingDelay = this.getTypingDelay(value?.params?.writingSpeed);
          this.dynamicTextTyping = true;
          this.typingTempoDelay = typingDelay;
        }
      });
    }

    const ev = new CustomEvent('chat-component-connected', {
      detail: true,
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(ev);

    this.currentUser = window.rws_currentUser || null;
  }

  private aiAssistCheck() {
    if (this.aiAssist && this.currentUser?.accountGrade?.promptAssist) {
      this.aiAssist.bindInputSource(this.questionInput);
      this.aiAssistantSignal = this.aiAssist.getExternalSignal();

      this.aiAssistantSignal?.value$.subscribe(async (value: IAssistSignalPayload | null) => {
        if (value?.command === 'pass_entry') {
          this.activeAssist = value?.payload;
        }
      });

      // Listen for webchat:submit event from ai-assist component
      this.aiAssist.addEventListener('webchat:submit', (event: Event) => {
        // Submit the form when ai-assist emits this event
        this.handleUserChatSubmit(event);
      });

      // Listen for webchat:text-insert event from ai-assist component (no auto-submit)
      this.aiAssist.addEventListener('webchat:text-insert', (event: Event) => {
        // Handle text insertion without auto-submit
        this.handleTextInsert(event as CustomEvent);
      });
    }
  }

  private boundHandleResize?: () => void;

  private handleResize(): void {
    // Debounce resize events
    if (this.resizeTimeout) {
      clearTimeout(this.resizeTimeout);
    }
    this.resizeTimeout = window.setTimeout(() => {
      this.autoResizeTextarea();
    }, 100);
  }

  handleSlotChanges(e: Event) {
    const theEvent = e as CustomEvent<IPromptSlotsContent>;

    this.overrides = {
      ...this.overrides,
      promptSlots: theEvent.detail,
    };
  }

  private resizeTimeout?: number;

  /**
   * Strip streamed HTML for the live text display: complete tags are removed
   * (block-level closing tags and <br> become spaces so paragraphs stay
   * separated), and a tag that starts but does not finish in this chunk is
   * buffered - its continuation is dropped from the next chunk.
   * The final message re-render replaces this plain-text view with the
   * properly formatted HTML, so no tags need to survive the live phase.
   */
  private stripTagsForLiveStream(chunk: string, state: { inTag: boolean }): string {
    let text = chunk;

    // Previous chunk ended inside a tag - drop everything up to its end ('>' or newline)
    if (state.inTag) {
      const gtIndex = text.indexOf('>');
      const nlIndex = text.indexOf('\n');
      let endIndex = -1;

      if (gtIndex !== -1 && nlIndex !== -1) {
        endIndex = Math.min(gtIndex, nlIndex);
      } else {
        endIndex = Math.max(gtIndex, nlIndex);
      }

      if (endIndex === -1) {
        // Still inside the tag - nothing to emit yet
        return '';
      }

      text = text.slice(endIndex + 1);
      state.inTag = false;
    }

    // Block boundaries keep paragraphs separated in the live plain-text view
    text = text
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|h[1-6]|li|ul|ol|table|tr|blockquote)>/gi, ' ');

    // Strip all remaining complete tags
    text = text.replace(/<[^>]*>/g, '');

    // A tag that starts but does not finish in this chunk is cut out and its
    // continuation is skipped in the next chunk
    const ltIndex = text.lastIndexOf('<');
    if (ltIndex !== -1 && text.indexOf('>', ltIndex) === -1) {
      const nlIndex = text.indexOf('\n', ltIndex);
      if (nlIndex !== -1) {
        text = text.slice(0, ltIndex) + text.slice(nlIndex + 1);
      } else {
        text = text.slice(0, ltIndex);
        state.inTag = true;
      }
    }

    return text;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();

    if (this.liveStreamChunkHandler) {
      window.removeEventListener('chat:live-stream-chunk', this.liveStreamChunkHandler);
      this.liveStreamChunkHandler = null;
    }

    this.liveStreamTextStates.clear();
    this.liveStreamContentStarted.clear();

    EventsHelper.removeFullScreenEventListeners.bind(this)();

    // Clean up resize timeout
    if (this.resizeTimeout) {
      clearTimeout(this.resizeTimeout);
    }

    // Remove resize event listener
    if (this.boundHandleResize) {
      window.removeEventListener('resize', this.boundHandleResize);
    }

    // Remove autocomplete event listener
    this.removeEventListener('autocomplete:state:change', this.handleAutocompleteStateChange.bind(this));

    // Remove keyboard shortcut event listeners
    this.removeEventListener('keyboard:web-search-toggle', this.handleWebSearchToggle.bind(this) as EventListener);
    this.removeEventListener('keyboard:advanced-prompts-toggle', this.handleAdvancedPromptsToggle.bind(this) as EventListener);
    this.removeEventListener('knowledge:selection:changed', this.handleKnowledgeSelectionChanged.bind(this) as EventListener);

    // Clean up keyboard shortcuts
    KeyboardShortcutsHelper.stopListening();

    // Cancel any pending request and clear thread state so messages don't
    // persist when the host view is removed (e.g. switching tutorials).
    this.chatController.cancelRequest();
    this.chatThread = [];
    this.isChatStarted = false;
    this.isDefaultPromptsEnabled = globalConfig.IS_DEFAULT_PROMPTS_ENABLED;
    this.initialMessages = [];
    this.currentQuestion = '';
    if (this.questionInput) {
      this.questionInput.value = '';
    }

    this.showControls = false;
    this.liveChatOn = false;
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null) {
    super.attributeChangedCallback(name, oldValue, newValue);

    // Handle dynamic attribute changes
    if (name === 'data-web-search') {
      this.webSearchEnabled = newValue === 'true';
    }

    if (name === 'data-deep-search') {
      this.deepSearchEnabled = newValue === 'true';
    }
  }

  static override get observedAttributes() {
    return [...(super.observedAttributes || []), 'data-web-search', 'data-deep-search'];
  }

  handleProgressEvent(event: Event) {
    const customEvent = event as CustomEvent;
    const { stage, message, percentage } = customEvent.detail;

    this.progressStage = stage || '';
    this.progressMessage = message || '';
    this.progressPercentage = percentage || 0;
    this.isShowingProgress = true;

    if (percentage >= 100 || stage === 'complete') {
      setTimeout(() => {
        this.isShowingProgress = false;
        this.progressPercentage = 0;
        this.progressMessage = '';
        this.progressStage = '';
      }, 1000);
    }
  }

  handleAutocompleteStateChange(event: Event) {
    const customEvent = event as CustomEvent;
    const { isOpen } = customEvent.detail;
    this.enterSubmitBlocked = isOpen;
  }

  handleWebSearchToggle(event: Event) {
    const customEvent = event as CustomEvent;
    const { enabled } = customEvent.detail;

    // Provide user feedback about the toggle
    this.dispatchEvent(new CustomEvent('show-notification', {
      detail: {
        message: `Web Search ${enabled ? 'enabled' : 'disabled'}`,
        type: 'info'
      },
      bubbles: true,
      composed: true
    }));
  }

  handleAdvancedPromptsToggle(event: Event) {
    const customEvent = event as CustomEvent;
    const { enabled } = customEvent.detail;

    // Provide user feedback about the toggle
    this.dispatchEvent(new CustomEvent('show-notification', {
      detail: {
        message: `Advanced Prompts ${enabled ? 'enabled' : 'disabled'}`,
        type: 'info'
      },
      bubbles: true,
      composed: true
    }));
  }

  overrideConfig() {
    if (this.customConfig && Object.keys(this.customConfig).length > 0) {
      globalConfig = { ...mainConfig, ...this.customConfig };
    }
    if (this.customTeasers && Object.keys(this.customTeasers).length > 0) {
      teaserListTexts = this.customTeasers;
    }
  }

  clearChat() {
    ThreadHelper.clearChat.bind(this)();
  }

  setQuestionInputValue(value: string): void {
    this.questionInput.value = DOMPurify.sanitize(value || '');
    this.currentQuestion = this.questionInput.value;
    this.autoResizeTextarea();
  }

  public setInputValue(value: string, append: boolean = false, send: boolean = false, hidden: boolean = false): void {
    console.log('[chat-component] setInputValue', { valueLength: value.length, append, send, hidden, currentQuestionHidden: this.currentQuestionHidden, value });

    if (hidden) {
      this.currentQuestion = value;
      this.questionInput.value = value; // Also set textarea value for hidden messages
      this.currentQuestionHidden = true;
    } else {
      if (append) {
        const currentValue = this.questionInput.value || '';
        const newValue = currentValue + value;
        this.setQuestionInputValue(newValue);
      } else {
        this.setQuestionInputValue(value);
      }
    }

    this.resetInputCheck();

    if (send) {
      console.log('[chat-component] submitting hidden user message, value:', value);
      this.handleUserChatSubmit(new Event('submit'));
    }
  }

  /**
   * Add a simulated AI message directly to the chat thread.
   * Accepts HTML content which will be rendered in the message area.
   * If dynamicTextTyping is enabled, the message will be typed out using the custom typer.
   */
  public addSimulatedAIMessage(htmlContent: string, options: Partial<ChatThreadEntry> = {}): void {
    const entry: ChatThreadEntry = {
      id: crypto.randomUUID(),
      text: [{ value: htmlContent, followingSteps: [] }],
      followupQuestions: [],
      citations: [],
      timestamp: Date.now(),
      isUserMessage: false,
      rawContent: htmlContent,
      ...options      
    };

    // If dynamic typing is enabled, use the typer to animate the message
    if (this.dynamicTextTyping) {
      this.addSimulatedAIMessageWithTyping(entry);
    } else {
      this.chatThread = [...this.chatThread, entry];
      this.isChatStarted = true;
      this.isDefaultPromptsEnabled = false;
      this.requestUpdate();
      this.dispatchEvent(new CustomEvent('chat:ai_message_complete', {
        detail: { simulated: true, entry },
        bubbles: true,
        composed: true
      }));
    }
  }

  /**
   * Add a simulated AI message with typing animation.
   * Creates a placeholder entry and uses the custom typer to type out the content.
   */
  private addSimulatedAIMessageWithTyping(entry: ChatThreadEntry): void {
    // Only one message may be typing at a time: print the previous one in full.
    this.forceFinishActiveTyping();

    const fullText = entry.text[0]?.value || '';
    
    // Create placeholder entry with empty text for the typer target
    const placeholderEntry = this.deepCloneChatThreadEntry(entry);
    placeholderEntry.text = placeholderEntry.text.map((t) => ({ ...t, value: '' }));

    this.simulatedEntryIds.add(placeholderEntry.id);

    // Add placeholder to chat thread
    this.chatThread = [...this.chatThread, placeholderEntry];
    this.isChatStarted = true;
    this.isDefaultPromptsEnabled = false;
    
    // Force update to render the placeholder before starting typer
    this.requestUpdate();
    
    // After render, set up the typer on the new message element
    this.updateComplete.then(() => {
      const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent;
      const messageArea = threadsComponent?.shadowRoot?.querySelector(`#typing-target-${placeholderEntry.id}`) as HTMLElement;

      if (messageArea) {
        // Mark thread as typing
        if (threadsComponent) {
          threadsComponent.isTyping = true;
        }

        const textForSpeech = this.autoTalkEnabled ? this.htmlToPlainText(fullText) : '';
        const speakFirst = !!textForSpeech.trim();

        // Create custom typer. With autotalk the typer waits for audio playback to start.
        this.customTyper = createCustomTyper(messageArea, {
          onDone: () => this.handleSimulatedMessageTyperDone(placeholderEntry, fullText),
          typingTempoDelay: this.typingTempoDelay,
          autoStart: !speakFirst,
        });
        this.typerTarget = messageArea;
        this.lastTypingEntryId = placeholderEntry.id;
        this.lastTypedFullText = '';
        this.emitWriting(true);

        // Feed the full text to the typer
        bufferTyping(this.customTyper, fullText);

        if (speakFirst) {
          console.log('[chat-component] autotalk: requesting speech before typing:', textForSpeech);
          this.simulatedTyperAwaitingPlayback = true;
          this.speakingMessageId = placeholderEntry.id;
          this.isTalking = 1;

          console.log('[chat-component] autotalk: waiting for audio playback to start', textForSpeech);

          this.dispatchEvent(new CustomEvent('chat:speak', {
            detail: { message: textForSpeech },
            bubbles: true,
            composed: true,
          }));
        }
      } else {
        // Fallback: if element not found, just add the full message
        this.chatThread = [...this.chatThread.slice(0, -1), entry];
        this.requestUpdate();
      }
    });
  }

  /**
   * Callback when simulated message typing is complete.
   * Replaces the placeholder with the full entry.
   * If autoTalk is enabled, triggers the speak action.
   */
  private handleSimulatedMessageTyperDone(placeholderEntry: ChatThreadEntry, fullText: string): void {
    const finalEntry = this.deepCloneChatThreadEntry(placeholderEntry);
    finalEntry.text = finalEntry.text.map((t) => ({ ...t, value: fullText }));

    const idx = this.chatThread.findIndex((e) => e.id === placeholderEntry.id);
    if (idx > -1) {
      this.chatThread = newListWithEntryAtIndex(this.chatThread, idx, finalEntry);
    }

    // Clean up typer state
    const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent;
    if (threadsComponent) {
      threadsComponent.isTyping = false;
    }

    this.customTyper?.destroy();
    this.customTyper = null;
    this.typerTarget = null;
    this.lastTypingEntryId = null;
    this.lastTypedFullText = '';
    this.customTyperDoneCallback = null;

    this.requestUpdate();

    this.simulatedTyperAwaitingPlayback = false;
    this.emitWriting(false);
    this.dispatchEvent(new CustomEvent('chat:ai_message_complete', {
      detail: { simulated: true, entry: finalEntry },
      bubbles: true,
      composed: true
    }));
    console.log('[chat-component] simulated typing done. messageId:', placeholderEntry.id);
  }

  /**
   * Force-finish a currently typing message: the whole text is printed immediately
   * and the typer completion handler persists the full entry in chatThread.
   */
  private forceFinishActiveTyping(): void {
    this.simulatedTyperAwaitingPlayback = false;

    if (this.customTyper) {
      this.customTyper.finish();
    }

    // Safety net: if the done handler did not clean up (e.g. typer already done), do it here.
    if (this.lastTypingEntryId) {
      const typedText = this.customTyper?.getTypedText() || '';
      const idx = this.chatThread.findIndex((e) => e.id === this.lastTypingEntryId);
      if (idx > -1) {
        const entry = this.chatThread[idx];
        if (entry.text.every((t) => !t.value)) {
          if (typedText) {
            const updated = this.deepCloneChatThreadEntry(entry);
            updated.text = updated.text.map((t) => ({ ...t, value: typedText }));
            this.chatThread = newListWithEntryAtIndex(this.chatThread, idx, updated);
          } else {
            this.chatThread = [...this.chatThread.slice(0, idx), ...this.chatThread.slice(idx + 1)];
          }
        }
      }
    }

    this.customTyper?.destroy();
    this.customTyper = null;
    this.typerTarget = null;
    this.lastTypingEntryId = null;
    this.lastTypedFullText = '';
    this.customTyperDoneCallback = null;
    this.emitWriting(false);
    const wasSimulated = this.lastTypingEntryId ? this.simulatedEntryIds.has(this.lastTypingEntryId) : false;
    this.dispatchEvent(new CustomEvent('chat:ai_message_complete', {
      detail: { simulated: wasSimulated },
      bubbles: true,
      composed: true
    }));
    const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent | null;
    if (threadsComponent) {
      threadsComponent.isTyping = false;
    }
  }

  /** Prints a still-typing simulated message in full so a real response can't overwrite it. */
  private finishSimulatedTyping(): void {
    if (this.lastTypingEntryId && this.simulatedEntryIds.has(this.lastTypingEntryId)) {
      this.forceFinishActiveTyping();
    }
  }

  private htmlToPlainText(html: string): string {
    const container = document.createElement('div');
    container.innerHTML = html;

    const walk = (node: Node): string => {
      let text = '';
      for (const child of Array.from(node.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          text += child.textContent || '';
        } else if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = (child as HTMLElement).tagName.toLowerCase();
          if (/^h[1-6]$/.test(tag)) {
            const headingText = child.textContent?.trim() || '';
            if (headingText) {
              text += `${headingText}<break time="600ms"/>`;
            }
          } else {
            text += walk(child);
          }
        }
      }
      return text;
    };

    return walk(container);
  }

  resetInputCheck() {
    this.isResetInput = !!this.questionInput.value;
  }

  handleVoiceInput(event: CustomEvent): void {
    event?.preventDefault();
    this.setQuestionInputValue(event?.detail?.input);
    this.resetInputCheck();
  }

  handleRecordingStateChange(event: CustomEvent): void {
    event?.preventDefault();
    const { isRecording } = event.detail;

    const recordingStateEvent = new CustomEvent('recording-state-change', {
      detail: { isRecording },
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(recordingStateEvent);
  }

  getMessageContext(): Message[] {
    if (this.chatThread.length === 1 && this.chatThread[0] === undefined) {
      this.chatThread = [];
    }
    return ThreadHelper.getMessageContext.bind(this)();
  }

  updateAssistContext(): void {
    // Only update assist context if AI assist is enabled
    if (this.currentUser?.accountGrade?.promptAssist) {
      HandlerHelper.handleDiscussionLLMTurn.bind(this)();
    }
  }

  // New method to trigger AI assist analysis after LLM response
  async triggerAIAssistAfterLLMResponse(): Promise<void> {
    // Only trigger AI assist if the feature is enabled and component is available
    if (this.aiAssist && this.currentUser?.accountGrade?.promptAssist && typeof (this.aiAssist as any).analyzeAfterLLMResponse === 'function') {
      try {
        await (this.aiAssist as any).analyzeAfterLLMResponse();
      } catch (error) {
        // Error handled silently
      }
    }
  }

  async handleUserChatSubmit(event: Event): Promise<void> {
    event.preventDefault();
    console.log('[chat-component] handleUserChatSubmit', {
      currentQuestion: this.currentQuestion,
      currentQuestionHidden: this.currentQuestionHidden,
      chatThreadLength: this.chatThread.length,
      generatingAnswer: this.chatController.generatingAnswer,
      eventTarget: event.target?.constructor?.name,
      eventType: event.type
    });

    if (!(this.overrides.avatar || this.overrides.selectedModel)) {
      console.log('No avatar or model in chat overrides');
      return;
    }

    // If currently streaming, cancel the active request before sending new one
    if (this.chatController.generatingAnswer || this.chatController.isProcessingResponse) {
      this.chatController.cancelRequest();
      // Wait briefly for cancellation to process
      await new Promise(resolve => setTimeout(resolve, 100));

      if (this.dynamicTextTyping) {
        this.cleanupDynamicTypingOnCancel();
      }
    }

    // Persist a still-typing simulated AI message before the real response starts,
    // otherwise its empty placeholder gets replaced by the new message.
    this.forceFinishActiveTyping();

    // Stop any currently playing audio, mirroring the thread stop-talking button.
    this.dispatchEvent(new CustomEvent('chat:stop-talking', {
      bubbles: true,
      composed: true,
    }));

    this.collapseAside(event);

    // Check if user has credits before allowing chat submission
    if (this.currentUser && this.currentBalance <= 0 && !['super_admin', 'enterprise'].includes(this.currentUser.role)) {
      // Emit popup event using the existing appEvents system
      const noCreditsEvent = new CustomEvent('appEvents.popupShow', {
        detail: {
          message: 'chat.noCredits.message',
          type: 'error',
          params: { balance: this.currentBalance }
        },
        bubbles: true,
        composed: true
      });
      this.dispatchEvent(noCreditsEvent);

      return; // Block chat execution
    }

    // Minimize AI assist window when submitting input
    if (this.aiAssist && typeof (this.aiAssist as any).toggleMinimize === 'function') {
      // Check if it's currently expanded (not minimized) before minimizing
      const currentMinimized = (this.aiAssist as any).minimized;
      if (!currentMinimized) {
        (this.aiAssist as any).toggleMinimize();
      }
    }

    // Clear any pending prompt-writing timeout in AI assist
    if (this.aiAssist && typeof (this.aiAssist as any).clearPromptWritingTimeout === 'function') {
      (this.aiAssist as any).clearPromptWritingTimeout();
    }

    await SubmitHelper.handleSubmit.bind(this)(requestOptions, chatHttpOptions);

    // Reset hidden flag so the next normal user message is visible.
    console.log('[chat-component] resetting currentQuestionHidden after submit');
    this.currentQuestionHidden = false;

    // Update assist context after user message is sent (but don't trigger analysis yet)
    setTimeout(() => {
      this.updateAssistContext();
    }, 500);
  }

  resetInputField(event: Event): void {
    event.preventDefault();
    this.questionInput.value = '';
    this.currentQuestion = '';
    this.isResetInput = false;
    this.autoResizeTextarea();
  }

  startLiveChat(event: Event): void {
    event.preventDefault();



    this.showControls = false;
    this.liveChatOn = true;
  }

  showDefaultPrompts(event: Event): void {
    if (!this.isDefaultPromptsEnabled) {
      ThreadHelper.resetThread.bind(this)(event);
    }
  }

  handleOnKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Enter' && !e.shiftKey && this.questionInput.value.trim().length > 0) {
      // If balance is 0, always prevent default to stop newlines
      if (this.currentBalance <= 0) {
        e.preventDefault();
        return;
      }

      // If autocomplete is open, prevent default
      if (this.enterSubmitBlocked) {
        e.preventDefault();
        return;
      }

      // Otherwise prevent default since we handle submission on keyup
      e.preventDefault();
    }
  }

  handleOnInputChange(e: KeyboardEvent | Event): void {
    this.resetInputCheck();
    this.autoResizeTextarea();

    if (e instanceof KeyboardEvent && e.key === 'Enter' && !e.shiftKey && this.questionInput.value.trim().length > 0) {
      // Always prevent default Enter behavior since we want Enter to submit, not add newlines
      e.preventDefault();

      // Block Enter submission if enter submit is blocked (e.g., autocomplete is open)
      if (this.enterSubmitBlocked) {
        return; // Don't submit, let the blocking component handle the Enter key
      }

      this.handleUserChatSubmit(e);
    }
  }

  async handlePasteEvent(e: ClipboardEvent): Promise<void> {
    // First handle file pasting through FilesHelper
    await FilesHelper.onPaste.bind(this)(e);

    // Then handle text auto-resize after a short delay to ensure paste content is processed
    setTimeout(() => {
      this.autoResizeTextarea();
      this.resetInputCheck();
    }, 10);
  }

  autoResizeTextarea(): void {
    if (!this.questionInput) return;

    // Reset height to auto to get the correct scrollHeight
    this.questionInput.style.height = 'auto';

    // Get the computed styles to access min and max height from CSS
    const computedStyle = getComputedStyle(this.questionInput);
    const minHeight = parseInt(computedStyle.minHeight) || 40;
    const maxHeight = parseInt(computedStyle.maxHeight) || 120;

    // Calculate the new height based on content
    const scrollHeight = this.questionInput.scrollHeight - 10;
    const newHeight = Math.min(Math.max(scrollHeight, minHeight), maxHeight);

    // Set the new height
    this.questionInput.style.height = `${newHeight}px`;

    // If content exceeds max height, enable scrolling
    if (scrollHeight > maxHeight) {
      this.questionInput.style.overflowY = 'auto';
    } else {
      this.questionInput.style.overflowY = 'hidden';
    }
  }

  handleUserChatCancel(event: Event): any {
    event?.preventDefault();
    this.chatController.cancelRequest();

    if (this.dynamicTextTyping) {
      this.cleanupDynamicTypingOnCancel();
    }
  }

  handleCodeExpandAside(event: Event | undefined = undefined, code: { id: string, code: string, language: string, preview?: boolean, ended?: boolean } | null = null): void {
    event?.preventDefault();

    if (code) {
      if (this.showCode?.ended) {
        code.ended = true;
        code.preview = this.showCode.preview;
      }
      this.showCode = { ...this.showCode, ...code };
    } else {
      this.showCode = code;
    }

    this.docPreview = null;
    this.openAside();
  }

  handleDocPreviewExpandAside(event: Event | undefined = undefined, doc: { id: string } | null = null): void {
    event?.preventDefault();

    if (!doc?.id) {
      return;
    }

    this.docPreview = doc;
    this.showCode = null;
    this.openAside();
  }

  handleSettingsExpandAside(event: Event | undefined = undefined): void {
    event?.preventDefault();
    this.showSettings = true;
  }

  openAside() {
    this.isAsideOpen = true;
  }

  collapseAside(event: Event): void {
    event.preventDefault();
    this.selectedCitation = undefined;
    this.docPreview = null;
    this.isAsideOpen = false;
  }



  override willUpdate(): void {
    const currentGeneratingAnswer = this.chatController.generatingAnswer;
    // Disable input only while awaiting response (before streaming starts)
    this.isDisabled = this.chatController.isAwaitingResponse && !this.chatController.isProcessingResponse;

    if (this.chatController.processingMessage) {
      const processingEntry = this.chatController.processingMessage as ChatThreadEntry;

      if ((this.chatThread.length === 1 && this.chatThread[0] === undefined) || !processingEntry || !processingEntry.id) {
        return;
      }

      const index = this.chatThread.findIndex((entry) => entry.id === processingEntry.id);
      // A finished message left in processingMessage must not be re-typed by the next request.
      const alreadyPersisted = index > -1 && this.chatThread[index].text.some((t) => !!t.value);

      const threadsComponent = this.shadowRoot?.querySelector('chat-thread-component') as ChatThreadComponent;

      // Reset typer state when a new processing message starts.
      // Only create a placeholder while actively generating, otherwise a
      // finished stream could re-enter here after finalizeTyping and spawn
      // a duplicate empty message / second typing pass.
      if (this.dynamicTextTyping && currentGeneratingAnswer && !processingEntry.isUserMessage && processingEntry.id && this.lastTypingEntryId !== processingEntry.id && !alreadyPersisted) {
        this.finishSimulatedTyping();

        // If the previous placeholder is still empty, replace it instead of stacking a new one.
        const prevIndex = this.chatThread.findIndex((entry) => entry.id === this.lastTypingEntryId);
        const prevEntry = prevIndex > -1 ? this.chatThread[prevIndex] : null;
        const prevEmpty = prevEntry && prevEntry.text.every((t) => !t.value);

        this.lastTypingEntryId = processingEntry.id;
        this.customTyper?.destroy();
        this.customTyper = null;
        this.typerTarget = null;
        this.lastTypedFullText = '';

        // Mark thread as typing so it renders an empty container for the typer
        if (threadsComponent) {
          threadsComponent.isTyping = true;
        }

        const placeholder = this.deepCloneChatThreadEntry(processingEntry);
        placeholder.text = placeholder.text.map((t) => ({ ...t, value: '' }));

        if (prevIndex > -1 && prevEmpty) {
          this.chatThread = newListWithEntryAtIndex(this.chatThread, prevIndex, placeholder);
        } else {
          this.chatThread = [...this.chatThread, placeholder];
        }
      }

      // User messages always render immediately; AI messages only get added
      // to chatThread here when dynamic typing is disabled (the typer owns
      // the placeholder while streaming).
      if (!this.dynamicTextTyping || processingEntry.isUserMessage) {
        this.chatThread =
          index > -1
            ? newListWithEntryAtIndex(this.chatThread, index, processingEntry)
            : [...this.chatThread, processingEntry];
      }

      // Signal to AI assist that LLM is streaming (don't update context during streaming to avoid infinite loops)
      if (this.aiAssist && typeof (this.aiAssist as any).setLLMStreaming === 'function') {
        (this.aiAssist as any).setLLMStreaming(true);
      }

    }

    // Check if generation just finished (transitioned from true to false)
    if (this.previousGeneratingAnswer && !currentGeneratingAnswer) {
      // Signal end of streaming to AI assist
      if (this.aiAssist && typeof (this.aiAssist as any).setLLMStreaming === 'function') {
        (this.aiAssist as any).setLLMStreaming(false);
      }

      //DONE TYPING
      if (this.dynamicTextTyping) {
        // Capture the final entry now so later controller mutations don't erase it.
        const finalEntry = this.deepCloneChatThreadEntry(this.chatController.processingMessage as ChatThreadEntry);
        if (this.customTyper && !this.customTyper.isDone()) {
          // Wait for the typer to drain its queue naturally, then finalize.
          this.customTyperDoneCallback = () => this.finalizeTyping(finalEntry);
        } else {
          this.finalizeTyping(finalEntry);
        }
      } else {
        const finalEntry = this.deepCloneChatThreadEntry(this.chatController.processingMessage as ChatThreadEntry);
        this.dispatchEvent(new CustomEvent('chat:ai_message_complete', {
          detail: { simulated: false, entry: finalEntry },
          bubbles: true,
          composed: true
        }));
      }

      // Update context and trigger analysis after LLM response is complete
      setTimeout(() => {
        this.updateAssistContext();
        this.triggerAIAssistAfterLLMResponse();
      }, 500); // Longer delay to ensure everything is settled
    }

    // Update previous state
    this.previousGeneratingAnswer = currentGeneratingAnswer;
  }

  public debugSlotContent() {

    const modelSelectSlot = this.shadowRoot?.querySelector('slot[name="model_select"]');

    const allSlots = this.shadowRoot?.querySelectorAll('slot');

    return {
      modelSelectSlot,
      allSlots,
      lightDOMContent: this.innerHTML,
      shadowDOMContent: this.shadowRoot?.innerHTML
    };
  }

  public getKeyboardShortcuts() {
    return KeyboardShortcutsHelper.getShortcuts();
  }

  toggleTalk(value: 0 | 1 | 2) {
    console.log('[chat-component] toggleTalk', value, 'speakingMessageId:', this.speakingMessageId);
    this.isTalking = value;

    // Playback started (2) or ended/failed/stopped (0): release the waiting typer
    if (value !== 1 && this.simulatedTyperAwaitingPlayback) {
      this.simulatedTyperAwaitingPlayback = false;
      console.log('[chat-component] starting typer, talk state:', value);
      this.customTyper?.start();
    }

    if (value === 0) {
      this.speakingMessageId = null;
    }
  }

  toggleThreadLoading(value?: boolean) {
    if (value !== undefined) {
      this.upperLoader = value;
      return;
    }

    this.upperLoader = !this.upperLoader;
  }

  handleTextInsert(event: CustomEvent) {
    const { text } = event.detail;

    // Insert the text into the input field without auto-submitting
    if (this.questionInput && text) {
      this.questionInput.value = text;
      this.currentQuestion = text; // Update the reactive property
      this.questionInput.focus();

      // Trigger input event to update any reactive properties and reset input check
      this.questionInput.dispatchEvent(new Event('input', { bubbles: true }));
      this.autoResizeTextarea();
      this.resetInputCheck(); // Ensure reset button appears

      // Do NOT call SubmitHelper.handleSubmit - let user review and submit manually
    }

    // Clear the active assist to close the modal
    this.activeAssist = null;

    // Also clear the active entry in the ai-assist component
    if (this.aiAssist && typeof (this.aiAssist as any).clearActiveEntry === 'function') {
      (this.aiAssist as any).clearActiveEntry();
    }
  }

  handleSuggestionApplied(event: CustomEvent) {
    const text = event.detail.text;
    const suggestion: IAISuggestion = event.detail.suggestion;

    // Insert the suggestion text into the input field
    if (this.questionInput) {

      this.collapseAside(event);

      if (suggestion.context === 'kdb_attachment') {
        this.aiAssistantSignal?.setValue({
          command: 'attach_file',
          payload: suggestion.kdb
        });

        this.dispatchEvent(new CustomEvent('selectionChanged', {
          detail: { selectedIds: suggestion.kdb ? [suggestion.kdb.kdbId.toString()] : [] },
          bubbles: true,
          composed: true
        }));

      } else {
        // For all text suggestions, use the no-auto-submit flow
        this.questionInput.value = text;
        this.currentQuestion = text; // Update the reactive property
        this.questionInput.focus();

        // Trigger input event to update any reactive properties and reset input check
        this.questionInput.dispatchEvent(new Event('input', { bubbles: true }));
        this.autoResizeTextarea();
        this.resetInputCheck(); // Ensure reset button appears

        // NO AUTO-SUBMIT - let user review and submit manually
      }
    }

    // Clear the active assist to close the modal
    this.activeAssist = null;

    // Also clear the active entry in the ai-assist component
    if (this.aiAssist && typeof (this.aiAssist as any).clearActiveEntry === 'function') {
      (this.aiAssist as any).clearActiveEntry();
    }
  }

  handleSuggestionsModalClose() {
    this.activeAssist = null;

    // Also clear the active entry in the ai-assist component
    if (this.aiAssist && typeof (this.aiAssist as any).clearActiveEntry === 'function') {
      (this.aiAssist as any).clearActiveEntry();
    }
  }

  removeStyle(event: Event, styleId: string) {
    event.preventDefault();
    event.stopPropagation();

    // Remove the style from selectedStyles array
    this.selectedStyles = this.selectedStyles.filter(style => style.id !== styleId);

    // Emit custom event to notify about style removal
    const removeStyleEvent = new CustomEvent('chat:remove:style', {
      detail: { styleId },
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(removeStyleEvent);

    // Force a re-render to update the UI
    this.requestUpdate();
  }

  removeProject(event: Event, projectId: string) {
    event.preventDefault();
    event.stopPropagation();

    // Remove the project from selectedProjects array
    this.selectedProjects = this.selectedProjects.filter(project => project.id !== projectId);

    // Notify knowledge picker about project removal
    this.notifyKnowledgePickerOfProjectRemoval(projectId);

    // Emit custom event to notify about project removal
    const removeProjectEvent = new CustomEvent('chat:remove:project', {
      detail: { projectId },
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(removeProjectEvent);

    // Force a re-render to update the UI
    this.requestUpdate();
  }

  private notifyKnowledgePickerOfProjectSelection(projectId: string, projectTitle: string) {
    const knowledgePicker = this.shadowRoot?.querySelector('knowledge-picker');
    if (knowledgePicker) {
      // Dispatch event to knowledge picker to select project and load its knowledge
      const event = new CustomEvent('chat:project:selected', {
        detail: { projectId, projectTitle },
        bubbles: true,
        composed: true
      });
      knowledgePicker.dispatchEvent(event);
    }
  }

  private notifyKnowledgePickerOfProjectRemoval(projectId: string) {
    const knowledgePicker = this.shadowRoot?.querySelector('knowledge-picker');
    if (knowledgePicker) {
      // Dispatch event to knowledge picker to remove project
      const event = new CustomEvent('chat:project:removed', {
        detail: { projectId },
        bubbles: true,
        composed: true
      });
      knowledgePicker.dispatchEvent(event);
    }
  }

  private handleKnowledgeSelectionChanged(event: Event) {
    const customEvent = event as CustomEvent<{ selectedIds: string[], fullKnowledgeIds?: string[], selectedKnowledge: any[] }>;
    const { selectedIds, fullKnowledgeIds } = customEvent.detail;

    // Update the selectedKnowledge array with knowledge IDs (not project IDs)
    this.selectedKnowledge = selectedIds || [];
    this.fullKnowledgeIds = fullKnowledgeIds || [];
  }

  handleKnowledgePickerChange(event: CustomEvent) {
    const { selectedIds, fullKnowledgeIds, selectedKnowledge } = event.detail;

    // Update the selectedKnowledge array with knowledge IDs
    this.selectedKnowledge = selectedIds || [];
    this.fullKnowledgeIds = fullKnowledgeIds || [];

    // Emit custom event for the main chat page to handle knowledge updates
    const kdbPickEvent = new CustomEvent('kdbPick', {
      detail: { selectedIds, fullKnowledgeIds, selectedKnowledge },
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(kdbPickEvent);

    // Emit custom event for other components that might need to know about knowledge selection
    const knowledgeChangeEvent = new CustomEvent('knowledge:selection:changed', {
      detail: { selectedIds, fullKnowledgeIds, selectedKnowledge },
      bubbles: true,
      composed: true
    });
    this.dispatchEvent(knowledgeChangeEvent);
  }

  handleAutoTalkClick(){
    this.autoTalkEnabled = !this.autoTalkEnabled;
    localStorage.setItem('chat:autoTalkEnabled', this.autoTalkEnabled ? 'ON' : 'OFF');
    this.dispatchEvent(new CustomEvent('autotalk:toggle', {
      detail: this.autoTalkEnabled,
      bubbles: true,
      composed: true
    }));
  }

  handleMobileFooterToggle() {
    this.isMobileFooterExpanded = !this.isMobileFooterExpanded;
  }

  override render() {
    return RenderHelper.mainRender.bind(this)(globalConfig, teaserListTexts);
  }
}
