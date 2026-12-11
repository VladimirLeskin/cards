export { createEngine, DeckEngine } from "./core/engine";
export { gainPool } from "./core/flow";
export { Match } from "./core/match";
export { defineModule } from "./core/module";
export { SetupError } from "./core/setup";
export { TableSession } from "./core/session";
export type { SeatBinding } from "./core/session";
export { validateModule } from "./core/validate";

export type {
  ApplyResult,
  CardDefinition,
  CardKind,
  CardView,
  ClientView,
  Command,
  Controller,
  CreateMatchOptions,
  Effect,
  EffectHandler,
  GameConfig,
  GameModule,
  GameState,
  HeroDefinition,
  LegalAction,
  MechanicsConfig,
  PlayerSetup,
  PlayerState,
  PlayerView,
  PropDefinition,
  ResourceDefinition,
  Side,
  TokenDefinition,
  DieDefinition,
} from "./core/types";
