import { provideAppTransloco } from '../../../core/i18n/testing-transloco';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideIonicAngular } from '@ionic/angular';
import { vi } from 'vitest';
import {
  formatDuration,
  MARGIN_OPTIONS,
  TimeRangeField,
  toMinutes,
  toTime,
} from './time-range-field';

describe('TimeRangeField', () => {
  let fixture: ComponentFixture<TimeRangeField>;
  let field: TimeRangeField;
  let time: FormControl<string>;
  let range: FormControl<number>;

  function render(
    inputs: { minTime?: string; isToCampus?: boolean; mode?: 'question' | 'tape' } = {},
  ) {
    TestBed.configureTestingModule({
      imports: [TimeRangeField],
      providers: [provideAppTransloco(), provideIonicAngular()],
    });
    time = new FormControl('', { nonNullable: true });
    range = new FormControl(30, { nonNullable: true });
    fixture = TestBed.createComponent(TimeRangeField);
    field = fixture.componentInstance;
    fixture.componentRef.setInput('timeControl', time);
    fixture.componentRef.setInput('rangeControl', range);
    fixture.componentRef.setInput('minTime', inputs.minTime);
    fixture.componentRef.setInput('isToCampus', inputs.isToCampus ?? true);
    fixture.componentRef.setInput('mode', inputs.mode ?? 'question');
    fixture.detectChanges();
  }

  const value = (): string | undefined =>
    (fixture.nativeElement as HTMLElement).querySelector('.time-range__value')?.textContent?.trim();

  beforeEach(() => {
    // Las 10:12: la hora que propone la ventana es la de dentro de media hora
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 21, 10, 12));
  });

  afterEach(() => vi.useRealTimers());

  it('starts empty and then shows only the chosen time', () => {
    render();
    expect(value()).toBe('Elige hora');

    time.setValue('09:00');
    fixture.detectChanges();
    expect(value()).toBe('09:00');
  });

  it('opens with a time half an hour from now and the default margin, and saves both', () => {
    render();

    field.open();
    expect(field.anchorTime()).toBe('10:45');
    expect(field.effectiveRange()).toBe(30);
    expect([field.startTime(), field.endTime()]).toEqual(['10:15', '10:45']);

    field.setMargin(60);
    field.accept();
    expect(time.value).toBe('10:45');
    expect(range.value).toBe(60);
    expect(field.isOpen()).toBe(false);
  });

  it('names the wheels in the language of the app when it opens', async () => {
    render();
    const wheels = document.createElement('ion-datetime');
    wheels.classList.add('hydrated');
    const root = wheels.shadowRoot ?? wheels.attachShadow({ mode: 'open' });
    root.innerHTML = '<div aria-label="Select an hour"></div>';
    const modal = document.createElement('div');
    modal.append(wheels);

    field.handlePresented({ target: modal } as unknown as Event);

    await vi.waitFor(() =>
      expect(root.querySelector('div')?.getAttribute('aria-label')).toBe('Hora'),
    );
  });

  it('discards the draft when closed without accepting', () => {
    render();
    time.setValue('09:00');

    field.open();
    field.setMargin(45);
    field.handleWheelChange('2026-12-21T11:00:00');
    field.close();

    expect([time.value, range.value]).toEqual(['09:00', 30]);
  });

  it('puts the range after the time when coming back from the campus', () => {
    render({ isToCampus: false });
    time.setValue('14:00');

    field.open();

    expect([field.startTime(), field.endTime()]).toEqual(['14:00', '14:30']);
  });

  // Hoy, a las 10:12, la primera hora posible es las 10:45 (minTime): al ir,
  // el margen no puede empezar antes de ahora, así que los que no caben se
  // desactivan y se aplica el mayor que cabe
  it('only offers the margins that fit between now and the time, today', () => {
    render({ minTime: '2026-12-21T10:45' });
    range.setValue(60);
    time.setValue('10:45');

    field.open();

    expect(field.maxMargin()).toBe(30);
    expect(field.effectiveRange()).toBe(30);
    expect(field.startTime()).toBe('10:15');

    // Más tarde, el margen elegido vuelve
    field.handleWheelChange('11:30');
    expect(field.effectiveRange()).toBe(60);
  });

  it('proposes another time when the saved one has already passed', () => {
    render({ minTime: '2026-12-21T10:45' });
    time.setValue('10:20');

    field.open();

    expect(field.anchorTime()).toBe('10:45');
  });

  it('moves the time with the keyboard on the tape, never before the first possible one', () => {
    render({ minTime: '2026-12-21T10:45', mode: 'tape' });
    field.open();
    const press = (key: string): void =>
      field.handleTapeKey(new KeyboardEvent('keydown', { key, cancelable: true }));

    press('ArrowRight');
    expect(field.anchorTime()).toBe('10:50');
    press('PageUp');
    expect(field.anchorTime()).toBe('11:50');
    press('PageDown');
    press('PageDown');
    expect(field.anchorTime()).toBe('10:45');
    press('Enter');
    expect(field.anchorTime()).toBe('10:45');

    // Inicio, Fin o el lector de pantalla cambian el range nativo
    field.handleTapeInput('720');
    expect(field.anchorTime()).toBe('12:00');
    field.handleTapeInput('0');
    expect(field.anchorTime()).toBe('10:45');
  });

  it('marks the field in red when the time is missing', () => {
    render();
    fixture.componentRef.setInput('hasError', true);
    fixture.detectChanges();
    const box = (fixture.nativeElement as HTMLElement).querySelector('.time-range__box');

    expect(box?.classList).toContain('time-range__box--error');
    expect(box?.getAttribute('aria-invalid')).toBe('true');
    expect(box?.getAttribute('aria-haspopup')).toBe('dialog');
  });
});

describe('time range helpers', () => {
  it('converts between times and minutes, within the day', () => {
    expect(toMinutes('08:30')).toBe(510);
    expect(toTime(510)).toBe('08:30');
    expect(toTime(-20)).toBe('00:00');
    expect(toTime(24 * 60)).toBe('23:55');
  });

  it('formats the margins', () => {
    expect(MARGIN_OPTIONS.map(formatDuration)).toEqual(['30 min', '45 min', '1 h']);
    expect(formatDuration(75)).toBe('1 h 15 min');
  });
});
