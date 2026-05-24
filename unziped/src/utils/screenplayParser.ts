/**
 * Screenplay format elements enum
 */
export type ScreenplayElementType = 'SCENE_HEADER' | 'ACTION' | 'CHARACTER' | 'PARENTHETICAL' | 'DIALOGUE' | 'BLANK';

export interface ScreenplayElement {
  type: ScreenplayElementType;
  text: string;
  characterName?: string;
  parenthetical?: string;
}

/**
 * Clean character name by stripping common suffixes like (O.S.), (V.O.), (CONT'D), etc.
 */
export function cleanCharacterName(rawName: string): string {
  let name = rawName.toUpperCase().trim();
  // Strip parentheses and suffixes like (V.O.), (O.S.), (CONT'D), (SUBTITLE), (FILTERED)
  name = name.replace(/\s*\(\s*(?:V\.O\.|O\.S\.|CONT'D|CONT|CON'T|O\.C\.|OS|VO|ON CAMERA|OFF SCREEN)\s*\)/i, '');
  // Strip general trailing parenthesis with words
  name = name.replace(/\s*\([^)]+\)$/, '');
  return name.trim();
}

/**
 * Checks if a line is a Scene Header (slugline)
 */
export function isSceneHeader(line: string): boolean {
  const trimmed = line.trim().toUpperCase();
  if (!trimmed) return false;

  // Standard industry screenplay scene header indicators
  const prefixes = [
    'INT.', 'EXT.', 'INT/EXT.', 'EXT/INT.', 'I/E.', 'I/E', 'EST.', 'ESTABLISHING',
    'INT ', 'EXT ', 'INT/EXT ', 'EXT/INT ', 'ESTABLISHING '
  ];

  for (const prefix of prefixes) {
    if (trimmed.startsWith(prefix)) {
      return true;
    }
  }

  // Common additional checks: if a line starts with 'SCENE' or is all caps and contains time/location patterns
  if (trimmed.startsWith('SCENE ') || trimmed.startsWith('SCENE-') || trimmed.startsWith('SEQUENCE ')) {
    return true;
  }

  // Has standard slugline indicators like - DAY, - NIGHT, - CONTINUOUS
  const hasTimelineIndicator = /\s+-\s+(?:DAY|NIGHT|LATER|CONTINUOUS|SAME|DAWN|DUSK|MORNING|SUNSET|SUNRISE|ANOTHER TIME)\b/i.test(trimmed);
  const isAllCaps = trimmed === line.trim() && /^[A-Z0-9_\s\-\.\'\#\/]+$/.test(trimmed);

  if (hasTimelineIndicator && isAllCaps) {
    return true;
  }

  return false;
}

/**
 * Checks if a line represents a character name in standard screenplay style.
 * Character lines are usually uppercase, indented (or centered), and contain only characters/parentheses.
 */
export function isCharacterName(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Scene headers take precedence, check if it's already a scene header
  if (isSceneHeader(line)) return false;

  // Character names are uppercase
  const isAllCaps = trimmed === trimmed.toUpperCase();
  if (!isAllCaps) return false;

  // Filter out actions or directions that could be ALL CAPS but are long
  if (trimmed.length > 35) return false;

  // Character names must be letters, numbers, spaces, dots, dashes, hash, or parenthesis
  const isValidCharPattern = /^[A-Z0-9\s\-\.\'\#\&\(\)]+$/.test(trimmed);
  if (!isValidCharPattern) return false;

  // Ensure it's not a parenthetical line by itself like "(MORE)" or "(LAUGHS)"
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    return false;
  }

  // Exclude common transitions in screenplays
  const transitions = [
    'CUT TO:', 'FADE IN:', 'FADE OUT:', 'FADE TO:', 'DISSOLVE TO:', 'FADE IN', 'FADE OUT', 'SMASH CUT:', 'MATCH CUT:'
  ];
  if (transitions.includes(trimmed)) {
    return false;
  }

  return true;
}

/**
 * Checks if a line is a parenthetical direction (e.g. "(sighs)" or "(to character)")
 */
export function isParenthetical(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('(') && trimmed.endsWith(')');
}

/**
 * Interactive Automated Screenplay Parser
 * Parses standard industry screenplay text and maps it to bracket syntax: [Character] (Emotion): Text
 * Mapped structures preserve Scene Headings and Action blocks as Narrator descriptions.
 */
export function parseScreenplayText(rawText: string): string {
  const lines = rawText.split('\n');
  const resultLines: string[] = [];
  
  let currentCharacter: string | null = null;
  let currentParenthetical: string | null = null;
  let currentDialogueBuffer: string[] = [];

  const flushDialogue = () => {
    if (currentCharacter && currentDialogueBuffer.length > 0) {
      const dialogueText = currentDialogueBuffer.join(' ').replace(/\s+/g, ' ').trim();
      if (dialogueText) {
        const parenPrefix = currentParenthetical ? ` (${currentParenthetical})` : '';
        resultLines.push(`[${currentCharacter}]${parenPrefix}: ${dialogueText}`);
      }
      currentDialogueBuffer = [];
      currentParenthetical = null;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Empty line signals end of dialogue block/paragraph
      flushDialogue();
      currentCharacter = null;
      continue;
    }

    // 1. Scene Header check
    if (isSceneHeader(rawLine)) {
      flushDialogue();
      currentCharacter = null;
      resultLines.push(`[Scene Header]: ${trimmed}`);
      continue;
    }

    // 2. Character Name check
    if (isCharacterName(rawLine)) {
      flushDialogue();
      currentCharacter = cleanCharacterName(trimmed);
      currentParenthetical = null;
      continue;
    }

    // 3. Parenthetical stage direction check
    if (isParenthetical(rawLine) && currentCharacter) {
      // If we already had dialogue lines for this character name, flush them first
      // OR if we are inside a dialogue sequence we can append parenthetical inline or set it.
      const parenContent = trimmed.substring(1, trimmed.length - 1).trim();
      
      if (currentDialogueBuffer.length > 0) {
        // Parenthetical found in the middle of a dialogue block. Write current dialogue, then switch parenthetical emotion
        flushDialogue();
        currentCharacter = currentCharacter; // Maintain speaker
        currentParenthetical = parenContent;
      } else {
        currentParenthetical = parenContent;
      }
      continue;
    }

    // 4. If we have a character active, this is dialogue
    if (currentCharacter) {
      // Check for inline parentheticals nested inside dialogue e.g., "Alright. (excited) Let's go!"
      currentDialogueBuffer.push(trimmed);
      continue;
    }

    // 5. Otherwise, it is an Action/Description paragraph
    // Let's filter out standard transitions like CUT TO: or FADE IN:
    const upperLine = trimmed.toUpperCase();
    if (upperLine === 'FADE IN:' || upperLine === 'FADE OUT:' || upperLine === 'CUT TO:') {
      resultLines.push(`[Scene Transition]: ${trimmed}`);
    } else {
      resultLines.push(`[Action]: ${trimmed}`);
    }
  }

  // Flush any final dialogue block
  flushDialogue();

  return resultLines.join('\n');
}
