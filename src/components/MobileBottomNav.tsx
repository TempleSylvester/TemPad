import React from 'react';
import { Bell, Briefcase, CalendarClock, Menu, StickyNote } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';

interface MobileBottomNavProps {
  onOpenMenu: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onOpenMenu }) => {
  const { activeView, setActiveView, setSelectedJobId } = useTemPad();

  const tabs = [
    { id: 'jobs' as const, label: 'Jobs', icon: Briefcase },
    { id: 'upcoming' as const, label: 'Upcoming', icon: CalendarClock },
    { id: 'reminders' as const, label: 'Reminders', icon: Bell },
    { id: 'notes' as const, label: 'Notes', icon: StickyNote },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed bottom-0 left-0 right-0 z-30 md:hidden bg-white/95 dark:bg-[#141715]/95 backdrop-blur-md border-t border-[#DCE3DE] dark:border-[#343B36] pb-safe"
    >
      <div className="grid grid-cols-5 h-15 items-center">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveView(tab.id);
                setSelectedJobId(null);
              }}
              className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[10px] font-medium transition ${
                active
                  ? 'text-[#299E49] dark:text-[#62E66B]'
                  : 'text-[#65716A] dark:text-[#A5ADA7]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex flex-col items-center justify-center min-h-[44px] gap-1 text-[10px] font-medium text-[#65716A] dark:text-[#A5ADA7]"
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </div>
    </nav>
  );
};
