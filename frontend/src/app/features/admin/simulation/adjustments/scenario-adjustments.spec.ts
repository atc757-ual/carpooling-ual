import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular';
import { SCENARIO_CONFIG } from '../simulation.testing';
import { draftsOf } from './adjustment-fields';
import { ScenarioAdjustmentsForm } from './scenario-adjustments';

describe('ScenarioAdjustmentsForm', () => {
  let fixture: ComponentFixture<ScenarioAdjustmentsForm>;
  let root: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ScenarioAdjustmentsForm],
      providers: [provideIonicAngular()],
    });
    fixture = TestBed.createComponent(ScenarioAdjustmentsForm);
    fixture.componentRef.setInput('scenario', SCENARIO_CONFIG);
    fixture.componentRef.setInput('drafts', draftsOf(SCENARIO_CONFIG));
    fixture.detectChanges();
    root = fixture.nativeElement as HTMLElement;
  });

  function type(index: number, value: string): HTMLElement {
    const input = root.querySelectorAll<HTMLElement>('ion-input')[index];
    input.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
    return input;
  }

  const toggle = () => root.querySelector('summary')?.textContent?.replace(/\s+/g, ' ').trim();

  it('starts folded, without changes or notices', () => {
    expect(root.querySelector('details')?.open).toBe(false);
    expect(toggle()).toBe('Ajustar supuestos');
    expect(root.querySelectorAll('ion-input')).toHaveLength(8);
    // Las etiquetas largas, en toda la fila
    expect(root.querySelectorAll('.adjustments__field--wide')).toHaveLength(2);
    expect(root.querySelector('.notice')).toBeNull();
    expect(root.querySelector('ion-button')).toBeNull();
  });

  it('counts the changes, warns that the run is exploratory and goes back', () => {
    type(2, '50');
    expect(toggle()).toBe('Ajustar supuestos · 1 cambio');
    type(3, '30');
    expect(toggle()).toBe('Ajustar supuestos · 2 cambios');
    expect(root.querySelector('output')?.textContent).toContain('Ejecución exploratoria');
    expect(fixture.componentInstance.drafts()).toMatchObject({
      adoptionRate: '50',
      timeWindowMin: '30',
    });

    const reset = root.querySelector('ion-button');
    expect(reset?.textContent?.trim()).toBe('Volver a los valores de S1');
    reset?.dispatchEvent(new Event('click'));
    fixture.detectChanges();

    expect(toggle()).toBe('Ajustar supuestos');
    expect(fixture.componentInstance.drafts()).toEqual(draftsOf(SCENARIO_CONFIG));
  });

  it('marks an invalid value also with the classes Ionic copies', () => {
    const margin = type(3, '90');

    for (const name of ['ion-invalid', 'ion-touched', 'ng-invalid', 'ng-touched']) {
      expect(margin.classList.contains(name)).toBe(true);
    }
    expect(root.querySelector('.notice')).toBeNull();
    expect(root.querySelector('ion-button')).not.toBeNull();

    type(3, '20');
    expect(margin.classList.contains('ng-invalid')).toBe(false);
  });
});
