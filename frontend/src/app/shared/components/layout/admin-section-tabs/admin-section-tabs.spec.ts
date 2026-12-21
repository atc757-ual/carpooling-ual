import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DIGITAL_TWIN_TABS } from '../../../../features/admin/admin-sections';
import { AdminSectionTabs } from './admin-section-tabs';

// Una fila que se desliza: su ancho visible, el total y lo deslizado
function navOf(scroll: { left: number; width: number; client: number }): HTMLElement {
  const nav = document.createElement('nav');
  Object.defineProperty(nav, 'scrollWidth', { value: scroll.width });
  Object.defineProperty(nav, 'clientWidth', { value: scroll.client });
  nav.scrollLeft = scroll.left;
  return nav;
}

describe('AdminSectionTabs', () => {
  let fixture: ComponentFixture<AdminSectionTabs>;

  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [AdminSectionTabs],
      providers: [provideRouter([])],
    });
    fixture = TestBed.createComponent(AdminSectionTabs);
    fixture.componentRef.setInput('tabs', DIGITAL_TWIN_TABS);
    fixture.componentRef.setInput('label', 'Pantallas de Gemelo digital');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows one link per screen in a named navigation', () => {
    const root = render();

    expect(root.querySelector('nav')?.getAttribute('aria-label')).toBe(
      'Pantallas de Gemelo digital',
    );
    expect(root.querySelectorAll('a')).toHaveLength(DIGITAL_TWIN_TABS.length);
  });

  it('fades each edge only while tabs are hidden on that side', () => {
    render();
    const tabs = fixture.componentInstance;

    tabs.updateEdges(navOf({ left: 0, width: 600, client: 300 }));
    expect([tabs.hasMoreStart(), tabs.hasMoreEnd()]).toEqual([false, true]);

    tabs.updateEdges(navOf({ left: 150, width: 600, client: 300 }));
    expect([tabs.hasMoreStart(), tabs.hasMoreEnd()]).toEqual([true, true]);

    tabs.updateEdges(navOf({ left: 300, width: 600, client: 300 }));
    expect([tabs.hasMoreStart(), tabs.hasMoreEnd()]).toEqual([true, false]);

    // Si caben todas, no se difumina nada
    tabs.updateEdges(navOf({ left: 0, width: 300, client: 300 }));
    expect([tabs.hasMoreStart(), tabs.hasMoreEnd()]).toEqual([false, false]);
  });

  it('centres the active tab in the row', () => {
    render();
    const nav = navOf({ left: 0, width: 600, client: 300 });
    const link = document.createElement('a');
    Object.defineProperty(link, 'offsetLeft', { value: 400 });
    Object.defineProperty(link, 'offsetWidth', { value: 100 });
    nav.appendChild(link);
    let scrolled = 0;
    Object.defineProperty(nav, 'scrollLeft', {
      get: () => scrolled,
      set: (value: number) => (scrolled = value),
    });

    fixture.componentInstance.handleActive(true, link);

    // 400 - (300 - 100) / 2 = 300: la pestaña queda en el centro
    expect(scrolled).toBe(300);
    expect(fixture.componentInstance.hasMoreStart()).toBe(true);
  });

  it('does not move the row for a tab that is not active', () => {
    render();
    const nav = navOf({ left: 0, width: 600, client: 300 });
    const link = document.createElement('a');
    nav.appendChild(link);

    fixture.componentInstance.handleActive(false, link);

    expect(nav.scrollLeft).toBe(0);
  });
});
