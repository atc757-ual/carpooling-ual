import type { Scenario } from './entities/scenario.entity';

// Copia de la configuración de un escenario tal y como estaba al lanzar la
// ejecución (RF-16, RNF-06): la ejecución se puede repetir aunque el escenario
// cambie después
export interface ScenarioConfig {
  code: string;
  name: string;
  users: number;
  adoptionRate: number;
  modalSplit: Record<string, number>;
  timeWindowMin: number;
  parameters: Record<string, unknown>;
}

export function toScenarioConfig(scenario: Scenario): ScenarioConfig {
  return {
    code: scenario.code,
    name: scenario.name,
    users: scenario.userCount,
    adoptionRate: scenario.adoptionRate,
    modalSplit: scenario.modalSplit,
    timeWindowMin: scenario.timeWindowMin,
    parameters: scenario.parameters,
  };
}

// Un escenario y la base con la que se compara
export interface ScenarioPair {
  scenario: ScenarioConfig;
  baseline: ScenarioConfig;
}

// Los parámetros que describen a la población, no al carpooling (staff.ts)
const POPULATION_PARAMETERS: ReadonlySet<string> = new Set([
  'staffUsers',
  'staffMorningShare',
  'baselineOccupancy',
]);

// El mismo día con y sin carpooling: la base toma la población del escenario
// (usuarios, reparto modal y personal). Si no, un escenario con más gente,
// como S2, parecería añadir coches solo porque su base tiene menos
export function toScenarioPair(
  scenario: Scenario,
  baseline: Scenario,
): ScenarioPair {
  const scenarioConfig = toScenarioConfig(scenario);
  const baselineConfig = toScenarioConfig(baseline);
  return {
    scenario: scenarioConfig,
    baseline: {
      ...baselineConfig,
      users: scenarioConfig.users,
      modalSplit: scenarioConfig.modalSplit,
      parameters: Object.fromEntries([
        ...Object.entries(baselineConfig.parameters).filter(
          ([name]) => !POPULATION_PARAMETERS.has(name),
        ),
        ...Object.entries(scenarioConfig.parameters).filter(([name]) =>
          POPULATION_PARAMETERS.has(name),
        ),
      ]),
    },
  };
}
