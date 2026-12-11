import { Match } from "./match";
import type { CreateMatchOptions, GameModule } from "./types";
import { validateModule } from "./validate";

export class DeckEngine {
  constructor(private readonly module: GameModule) {
    const errors = validateModule(module);
    if (errors.length > 0) {
      throw new Error(`Конфиг «${module.config.id}» не прошёл проверку:\n${errors.join("\n")}`);
    }
  }

  createMatch(options: CreateMatchOptions): Match {
    return Match.create(this.module, options);
  }

  restoreMatch(serialized: string): Match {
    return Match.restore(serialized, this.module);
  }
}

export function createEngine(module: GameModule): DeckEngine {
  return new DeckEngine(module);
}
