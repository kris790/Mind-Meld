import React from 'react';
import { Home, BarChart2, Award } from './Icons';
import { ScreenName } from '../types';

interface BottomNavProps {
  activeScreen: ScreenName;
  onNavigate: (screen: ScreenName) => void;
}

const navItems = [
  { name: 'Home', screen: 'home', icon: Home },
  { name: 'Progress', screen: 'progress', icon: BarChart2 },
  { name: 'Leaderboard', screen: 'leaderboard', icon: Award },
];

const BottomNav: React.FC<BottomNavProps> = ({ activeScreen, onNavigate }) => {
  return (
    <div className="border-t bg-[rgb(var(--card))] border-[rgb(var(--border))] p-4 flex justify-around sticky bottom-0">
      {navItems.map((item) => {
        const isActive = activeScreen === item.screen;
        return (
          <button
            key={item.name}
            onClick={() => onNavigate(item.screen as ScreenName)}
            className={`flex flex-col items-center gap-1 text-xs transition-colors duration-200 ${
              isActive ? 'text-[rgb(var(--foreground))] font-bold' : 'text-[rgb(var(--muted-foreground))] hover:text-[rgb(var(--foreground))]'
            }`}
          >
            <item.icon size={24} strokeWidth={isActive ? 2.5 : 2} />
            <span>{item.name}</span>
          </button>
        );
      })}
    </div>
  );
};

export default BottomNav;