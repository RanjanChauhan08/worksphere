import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SideNav } from '@/components/layout/SideNav';
import { NAV_ITEMS } from '@/lib/navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/manager' }));

describe('SideNav', () => {
  it('renders a labelled navigation with the role items', () => {
    render(<SideNav items={NAV_ITEMS.project_manager} />);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(NAV_ITEMS.project_manager.length);
  });

  it('marks only the current page with aria-current', () => {
    render(<SideNav items={NAV_ITEMS.project_manager} />);
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'New project' })).not.toHaveAttribute('aria-current');
  });

  it('does not leak other roles’ links', () => {
    render(<SideNav items={NAV_ITEMS.member} />);
    expect(screen.queryByRole('link', { name: 'Organizations' })).not.toBeInTheDocument();
  });
});
