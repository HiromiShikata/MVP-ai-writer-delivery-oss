import { beforeAll } from 'vitest';

export type PreparationStep = () => Promise<void>;

export type Preparation = {
  readonly steps: ReadonlyArray<PreparationStep>;
  completedSteps: number;
};

export const createPreparation = (
  steps: ReadonlyArray<PreparationStep>,
): Preparation => ({ steps, completedSteps: 0 });

export const runPreparationSteps = async (
  preparation: Preparation,
  untilStep: number,
) => {
  while (preparation.completedSteps < untilStep) {
    const step = preparation.steps[preparation.completedSteps];
    if (!step) throw new Error('no preparation step is left to run');
    await step();
    preparation.completedSteps += 1;
  }
};

export const completePreparation = (preparation: Preparation) =>
  runPreparationSteps(preparation, preparation.steps.length);

export const registerPreparationHooks = (preparation: Preparation) => {
  preparation.steps.forEach((_, index) => {
    beforeAll(() => runPreparationSteps(preparation, index + 1));
  });
};
