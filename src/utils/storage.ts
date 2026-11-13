import { CommanderCard } from '../types/commander';
import { mapScryfallCardToCommander } from './commanderLogic';
import { assertCommanderCard } from './catalog';

/** Custom datasets are separate from live result sequences. Reject partial conversions. */
export function parseImportedCommandersJson(jsonText: string): CommanderCard[] {
  const parsed = JSON.parse(jsonText);
  const rawList: unknown[] = Array.isArray(parsed) ? parsed
    : Array.isArray(parsed?.data) ? parsed.data
      : Array.isArray(parsed?.commanders) ? parsed.commanders : [];
  return rawList.map((raw, index) => {
    if (!raw || typeof raw !== 'object') throw new Error(`Invalid commander at row ${index + 1}.`);
    const card = mapScryfallCardToCommander(raw);
    if (!card || !card.name.trim()) throw new Error(`Invalid commander at row ${index + 1}.`);
    assertCommanderCard(card);
    return card;
  });
}
