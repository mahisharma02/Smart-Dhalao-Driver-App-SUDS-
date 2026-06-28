import React from 'react'
import { NavLink } from 'react-router-dom'
import { Home, Map, Clock, User, BarChart2 } from 'lucide-react'

const tabs = [
  { to: '/home', icon: Home, labelKey: 'home' },
  { to: '/map', icon: Map, labelKey: 'map' },
  { to: '/performance', icon: BarChart2, labelKey: 'performance' },
  { to: '/history', icon: Clock, labelKey: 'history' },
  { to: '/profile', icon: User, labelKey: 'profile' },
]

export const BottomNav = ({ t }) => (
  <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-card border-t border-border flex z-50 safe-bottom">
    {tabs.map(({ to, icon: Icon, labelKey }) => (
      <NavLink
        key={to}
        to={to}
        className={({ isActive }) =>
          `flex-1 flex flex-col items-center justify-center pt-2.5 pb-2 gap-1 min-h-[60px] transition-colors ${
            isActive ? 'text-primary' : 'text-text-muted hover:text-text-main'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icon 
              size={24} 
              strokeWidth={isActive ? 2 : 1.5} 
              fill={isActive ? 'currentColor' : 'none'} 
              className="transition-all duration-200"
            />
            <span className={`text-[11px] leading-none ${isActive ? 'font-semibold' : 'font-medium'}`}>
              {t(labelKey)}
            </span>
          </>
        )}
      </NavLink>
    ))}
  </nav>
)
