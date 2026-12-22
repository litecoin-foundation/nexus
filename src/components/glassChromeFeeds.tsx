import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {DerivedValue, SharedValue} from 'react-native-reanimated';
import type {CanvasRef, SkPicture} from 'react-native-skia';

import type {GlassTxRowModels} from './GlassTxRows';
import type {ShopRowModels} from './GiftCardShop/GlassShopRows';
import type {ShopLogoImages} from './GiftCardShop/shopLogoImages';
import type {SwapFormRow} from './BasicSwap/SwapSkiaRows';

// The glass tab bar and its canvas are app chrome above the navigator; the
// wallet and shop screens publish what the chrome draws through these feeds,
// the same channel pattern as cardUnderlay. Shared values keep their
// identity across publishes, so the canvas mappers never rebuild.

export interface GlassWalletFeed {
  rowModels: GlassTxRowModels;
  mainSheetsTranslationY: SharedValue<number>;
  txListScrollY: SharedValue<number>;
  listHeaderOffset: SharedValue<number>;
  showTxList: boolean;
  cardSwapOpacity: SharedValue<number>;
  contentActivity: SharedValue<number>;
  activeSheet: number;
  onSelectSection: (index: number) => void;
  // content drags shrink the bar; the shop's scroller reports through this
  onContentActivity: () => void;
  // wallet modals used to cover the in-screen bar; the chrome fades instead
  barSuppressed: boolean;
  // Block taps immediately. The intro and glass modals control the visual
  // handoff on the UI thread once their surfaces are ready.
  overlayOpen: boolean;
  walletChromeOpacity: DerivedValue<number>;
}

export interface GlassShopFeed {
  presented: boolean;
  // true while the transition is past the hand-off point (0.4): the shop's
  // header has taken over from the wallet's, which stops taking touches
  ownsHeader: boolean;
  rowModels: ShopRowModels;
  scrollY: SharedValue<number>;
  logos: ShopLogoImages;
  transition: SharedValue<number>;
  headerHeight: DerivedValue<number>;
  onSelectSection: (index: number) => void;
  drawerOpen: boolean;
  onBack: () => void;
  onToggleDrawer: () => void;
}

// The search screen takes the sheet whole rather than morphing it: the chrome
// is cut on the commit it lands and returns under its lifting page.
export interface GlassSearchFeed {
  // true from mount until the close starts
  presented: boolean;
  // 0 wallet, 1 search
  transition: SharedValue<number>;
}

export interface GlassSwapFeed {
  presented: boolean;
  ownsHeader: boolean;
  transition: SharedValue<number>;
  headerHeight: DerivedValue<number>;
  // Only the editable form extends behind the bar. Its native inputs stay
  // interactive while the glass samples the same content at its scroll offset.
  form: {
    picture: SharedValue<SkPicture | null>;
    setRows: (rows: SwapFormRow[]) => void;
    scrollY: SharedValue<number>;
    viewportHeight: SharedValue<number>;
    contentTop: SharedValue<number>;
    offsetY: DerivedValue<number>;
    opacity: DerivedValue<number>;
  } | null;
  onSelectSection: (index: number) => void;
}

// Give the native scroller the very same offset as the canvas on its first
// render, before the asynchronous chrome publisher has run.
export const SwapFormContext = createContext<GlassSwapFeed['form']>(null);

interface Feeds {
  wallet: GlassWalletFeed | null;
  shop: GlassShopFeed | null;
  search: GlassSearchFeed | null;
  swap: GlassSwapFeed | null;
}

const WalletFeedContext = createContext<GlassWalletFeed | null>(null);
const ShopFeedContext = createContext<GlassShopFeed | null>(null);
const SwapFeedContext = createContext<GlassSwapFeed | null>(null);
const SetSwapContext = createContext<(feed: GlassSwapFeed | null) => void>(
  () => {},
);
const SearchFeedContext = createContext<GlassSearchFeed | null>(null);
const SetWalletContext = createContext<(feed: GlassWalletFeed | null) => void>(
  () => {},
);
const SetShopContext = createContext<(feed: GlassShopFeed | null) => void>(
  () => {},
);
const SetSearchContext = createContext<(feed: GlassSearchFeed | null) => void>(
  () => {},
);

// The one channel that runs the other way: the chrome's canvas records the
// rows on the UI thread and the wallet's overlays draw that same recording,
// rather than each shaping its own window of paragraphs.
export interface GlassRowsLayer {
  picture: SharedValue<SkPicture>;
  contentHeight: SharedValue<number>;
}

const RowsLayerContext = createContext<GlassRowsLayer | null>(null);
const SetRowsLayerContext = createContext<
  (layer: GlassRowsLayer | null) => void
>(() => {});

// The top half lives inside the wallet screen, the rows above the navigator.
// The unlock overlay needs to see the first presentation of both surfaces.
export const WalletCanvasesContext = createContext<{
  backdrop: React.RefObject<CanvasRef | null>;
  rows: React.RefObject<CanvasRef | null>;
} | null>(null);

export const GlassChromeProvider: React.FC<{children: React.ReactNode}> = ({
  children,
}) => {
  const [wallet, setWallet] = useState<GlassWalletFeed | null>(null);
  const [shop, setShop] = useState<GlassShopFeed | null>(null);
  const [swap, setSwap] = useState<GlassSwapFeed | null>(null);
  const [search, setSearch] = useState<GlassSearchFeed | null>(null);
  const [rowsLayer, setRowsLayer] = useState<GlassRowsLayer | null>(null);
  const canvases = useMemo(
    () => ({
      backdrop: React.createRef<CanvasRef>(),
      rows: React.createRef<CanvasRef>(),
    }),
    [],
  );
  return (
    <SetSwapContext.Provider value={setSwap}>
      <SwapFeedContext.Provider value={swap}>
        <SetWalletContext.Provider value={setWallet}>
          <SetShopContext.Provider value={setShop}>
            <SetSearchContext.Provider value={setSearch}>
              <SetRowsLayerContext.Provider value={setRowsLayer}>
                <WalletFeedContext.Provider value={wallet}>
                  <ShopFeedContext.Provider value={shop}>
                    <SearchFeedContext.Provider value={search}>
                      <RowsLayerContext.Provider value={rowsLayer}>
                        <WalletCanvasesContext.Provider value={canvases}>
                          {children}
                        </WalletCanvasesContext.Provider>
                      </RowsLayerContext.Provider>
                    </SearchFeedContext.Provider>
                  </ShopFeedContext.Provider>
                </WalletFeedContext.Provider>
              </SetRowsLayerContext.Provider>
            </SetSearchContext.Provider>
          </SetShopContext.Provider>
        </SetWalletContext.Provider>
      </SwapFeedContext.Provider>
    </SetSwapContext.Provider>
  );
};

// Publish on every render so state-driven redraws flow through; clear on
// unmount. Callers memoize the feed so quiet renders publish the same one.
export const useGlassWalletFeedPublisher = (feed: GlassWalletFeed) => {
  const setWallet = useContext(SetWalletContext);
  useEffect(() => {
    setWallet(feed);
  }, [feed, setWallet]);
  useEffect(() => () => setWallet(null), [setWallet]);
};

export const useGlassShopFeedPublisher = (feed: GlassShopFeed) => {
  const setShop = useContext(SetShopContext);
  useEffect(() => {
    setShop(feed);
  }, [feed, setShop]);
  useEffect(() => () => setShop(null), [setShop]);
};

export const useGlassSearchFeedPublisher = (feed: GlassSearchFeed) => {
  const setSearch = useContext(SetSearchContext);
  useEffect(() => {
    setSearch(feed);
  }, [feed, setSearch]);
  useEffect(() => () => setSearch(null), [setSearch]);
};

export const useGlassSwapFeedPublisher = (feed: GlassSwapFeed) => {
  const setSwap = useContext(SetSwapContext);
  useEffect(() => {
    setSwap(feed);
  }, [feed, setSwap]);
  useEffect(() => () => setSwap(null), [setSwap]);
};

export const useGlassSwapFeed = (): GlassSwapFeed | null =>
  useContext(SwapFeedContext);

// Shared values keep their identity for the canvas's life, so a memoized
// layer publishes once and never re-renders subscribers again.
export const useGlassRowsLayerPublisher = (layer: GlassRowsLayer) => {
  const setRowsLayer = useContext(SetRowsLayerContext);
  useEffect(() => {
    setRowsLayer(layer);
    return () => setRowsLayer(null);
  }, [layer, setRowsLayer]);
};

export const useGlassRowsLayer = (): GlassRowsLayer | null =>
  useContext(RowsLayerContext);

// Subscribe to ONE feed wherever only one is read — a screen that publishes
// the other must not re-render on its own publish.
export const useGlassWalletFeed = (): GlassWalletFeed | null =>
  useContext(WalletFeedContext);

export const useGlassShopFeed = (): GlassShopFeed | null =>
  useContext(ShopFeedContext);

// For the chrome itself, which draws from all of them and publishes none.
export const useGlassChromeFeeds = (): Feeds => {
  const wallet = useContext(WalletFeedContext);
  const shop = useContext(ShopFeedContext);
  const search = useContext(SearchFeedContext);
  const swap = useContext(SwapFeedContext);
  return useMemo(
    () => ({wallet, shop, search, swap}),
    [wallet, shop, search, swap],
  );
};
