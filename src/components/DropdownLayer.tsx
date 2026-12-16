import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
} from 'react';

const Layer = createContext<((node: React.ReactNode) => void) | null>(null);

// Anchored menus need to draw above the shared Skia canvas, in the same
// window coordinates as their trigger. Keep the navigator mounted beneath.
export const DropdownHost = ({children}: React.PropsWithChildren) => {
  const [menu, setMenu] = useState<React.ReactNode>(null);
  return (
    <Layer.Provider value={setMenu}>
      {children}
      {menu}
    </Layer.Provider>
  );
};

export const DropdownLayer = ({children}: React.PropsWithChildren) => {
  const show = useContext(Layer);
  useLayoutEffect(() => {
    show?.(children);
    return () => show?.(null);
  }, [show, children]);
  return show ? null : <>{children}</>;
};
