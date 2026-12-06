import { ADMIN_SECTIONS, sectionOfUrl } from './admin-sections';

describe('sectionOfUrl', () => {
  it('finds the section of a screen, of one of its tabs and of a detail', () => {
    expect(sectionOfUrl('/admin/digital-twin')?.label).toBe('Gemelo digital');
    expect(sectionOfUrl('/admin/simulation?scenario=s1')?.label).toBe('Gemelo digital');
    expect(sectionOfUrl('/admin/digital-twin/calibration')?.label).toBe('Gemelo digital');
    expect(sectionOfUrl('/admin/catalogs#faqs')?.label).toBe('Configuración');
    expect(sectionOfUrl('/admin/users/42')?.label).toBe('Usuarios');
  });

  it('finds no section outside the panel screens', () => {
    expect(sectionOfUrl('/admin')).toBeUndefined();
    expect(sectionOfUrl('/admin/usersx')).toBeUndefined();
  });

  it('links each grouped section to its first tab', () => {
    for (const section of ADMIN_SECTIONS.filter(({ tabs }) => tabs)) {
      expect(section.tabs?.[0].path).toBe(section.path);
    }
  });
});
