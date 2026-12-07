import { LitElement, html, PropertyValues } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { addIconSheet } from '../utils';
import { styles } from '../styles/reasoning-viewer.js';

// Import parser rules for reasoning text
import { HeaderRule } from '../core/parser/rules/header-rule.js';
import { TextFormattingRule } from '../core/parser/rules/text-formatting-rule.js';
import { LineBreakRule } from '../core/parser/rules/line-break-rule.js';

@customElement('reasoning-viewer')
export class ReasoningViewer extends LitElement {
  @property({ attribute: 'streaming', type: Boolean }) streaming = false;
  @property({ attribute: 'closed', type: Boolean }) closed = false;
  @property({ attribute: 'label', type: String }) label = 'Reasoning';

  @property({ attribute: 'component-id' }) componentId = '';
  @property({ type: String }) reasoningText: string = '';

  @state() dropdownShown = true;

  @query('.reasoning-content')
  private reasoningContent!: HTMLDivElement;

  static override styles = [styles];

  /**
   * Parse reasoning text using header and text formatting rules
   * @param text - The raw reasoning text to parse
   * @returns Parsed HTML string
   */
  private parseReasoningText(text: string): string {
    if (!text) {
      return '';
    }

    // Initialize parser rules for reasoning
    const headerRule = new HeaderRule();
    const textFormattingRule = new TextFormattingRule();
    const lineBreakRule = new LineBreakRule();

    let processedText = text;

    // First pass: Apply header formatting using the public processFullText method
    processedText = headerRule.processFullText(processedText);

    // Second pass: Apply text formatting (bold/italic)
    processedText = textFormattingRule.processFullText(processedText);

    // Third pass: Apply line break formatting (converts \n to <br/>)
    processedText = lineBreakRule.processFullText(processedText);

    return processedText;
  }

  override async connectedCallback() {
    super.connectedCallback();

    await addIconSheet.bind(this)();

    if(this.closed){
      this.dropdownShown = false;
    }
  }

  private hasRenderedOnce = false;
  private followStream = false;

  private isScrolledNearBottom(): boolean {
    const content = this.reasoningContent;
    if (!content) {
      return true;
    }
    return content.scrollHeight - content.scrollTop - content.clientHeight < 40;
  }

  private scrollContentToBottom(): void {
    const content = this.reasoningContent;
    if (content) {
      content.scrollTop = content.scrollHeight;
    }
  }

  override willUpdate(changedProperties: PropertyValues): void {
    super.willUpdate(changedProperties);

    // Capture whether the user is at the bottom BEFORE new reasoning renders,
    // so a large incoming chunk isn't mistaken for the user scrolling away.
    if (changedProperties.has('reasoningText')) {
      this.followStream = this.dropdownShown && this.hasRenderedOnce && this.isScrolledNearBottom();
    }
  }

  override updated(changedProperties: PropertyValues): void {
    super.updated(changedProperties);

    const isFirstUpdate = !this.hasRenderedOnce;
    this.hasRenderedOnce = true;

    // Follow the stream: keep the newest reasoning in view so the viewer never
    // looks frozen once content outgrows max-height. The first update
    // (history/initial messages) intentionally starts at the top.
    if (!isFirstUpdate && changedProperties.has('reasoningText') && this.followStream) {
      this.scrollContentToBottom();
    }

    // Re-opening the viewer while the response is streaming jumps to the latest reasoning.
    if (changedProperties.has('dropdownShown') && this.dropdownShown && this.streaming) {
      this.scrollContentToBottom();
    }
  }

  close(){
    // Add a slight delay to make the transition visible
    if (this.dropdownShown) {
      this.dropdownShown = false;
      this.requestUpdate();
    }
  }

  override render() {
    return html`
      <div class="reasoning-container ${this.streaming ? 'streaming' : ''}">
        <div class="reasoning-header" @click="${this.toggleDropdown}">
          <div class="header-content">
            <i class="simple-icon-bulb"></i>
            <h4 class="reasoning-title">${this.label}</h4>          
          </div>
          <i class="simple-icon-arrow-${this.dropdownShown ? 'up' : 'down'}"></i>
        </div>
        
        <div class="reasoning-content ${this.dropdownShown ? '' : 'collapsed'}">
             ${html`<div class="step-content" .innerHTML="${this.parseReasoningText(this.reasoningText)}"></div>`}
        </div>
      </div>
    `;
  }

  private toggleDropdown() {
    this.dropdownShown = !this.dropdownShown;
    this.requestUpdate();
  }

  updateReasoning(text: string) {
    if (text && text.trim()) {      
      // Update the reasoningSteps array immutably to trigger re-render
      this.reasoningText += text;
      this.requestUpdate();
    }
  }

  clearReasoning() {
    this.reasoningText = '';
    this.requestUpdate();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'reasoning-viewer': ReasoningViewer;
  }
}
