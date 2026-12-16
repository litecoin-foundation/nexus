import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
} from 'react';
import {
  Image,
  PixelRatio,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
  type LayoutRectangle,
  type TextStyle,
  type ViewProps,
} from 'react-native';
import {shallowEqual} from 'react-redux';

import BlueButtonV2 from '../ButtonsV2/BlueButtonV2';
import type {SwapPart, SwapFormRow, SwapShape} from './SwapSkiaRows';

// The controls remain the hit targets, text editors and accessibility tree.
// Collect their Yoga frames relative to the content root, never screen-space
// measurements. A scroll changes only the canvas transform.
type Node = {
  children: Set<Node>;
  frame?: LayoutRectangle;
  shape?: SwapShape;
  z: number;
  invalidate: () => void;
};

const Parent = createContext<Node | null>(null);

function flatten(node: Node, x: number, y: number, parts: SwapPart[]): boolean {
  if (!node.frame) return false;
  const {width, height} = node.frame;
  x += node.frame.x;
  y += node.frame.y;
  if (node.shape && width > 0 && height > 0) {
    parts.push({x, y, width, height, shape: node.shape});
  }
  for (const child of [...node.children].sort((a, b) => a.z - b.z)) {
    if (!flatten(child, x, y, parts)) return false;
  }
  return true;
}

function rowsFor(root: Node): SwapFormRow[] | null {
  if (!root.frame) return null;
  const nodes = [...root.children].sort(
    (a, b) => (a.frame?.y ?? 0) - (b.frame?.y ?? 0),
  );
  const rows: SwapFormRow[] = [];
  let top = 0;
  for (const node of nodes) {
    const parts: SwapPart[] = [];
    if (!flatten(node, 0, -top, parts)) return null;
    const end = node.frame!.y + node.frame!.height;
    rows.push({height: end - top, parts});
    top = end;
  }
  return rows;
}

// Shape references stay stable until their primitive fields change. Compare
// those references and the measured frames without serializing the whole form.
function sameRows(rows: SwapFormRow[], previous: SwapFormRow[]) {
  return (
    rows.length === previous.length &&
    rows.every(({height, parts}, i) => {
      const prior = previous[i];
      return (
        height === prior.height &&
        parts.length === prior.parts.length &&
        parts.every((part, j) => shallowEqual(part, prior.parts[j]))
      );
    })
  );
}

type LayoutProps = ViewProps & {
  publish?: (rows: SwapFormRow[]) => void;
  onOrigin: (y: number) => void;
};

export const SwapLayout = ({
  publish,
  onOrigin,
  children,
  ...props
}: LayoutProps) => {
  const root = useMemo<Node>(
    () => ({children: new Set(), z: 0, invalidate: () => {}}),
    [],
  );
  useLayoutEffect(() => {
    if (!publish) return;
    let frame: number | undefined;
    let previous: SwapFormRow[] = [];
    root.invalidate = () => {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        // If a new control is awaiting its first layout, expose the live
        // native view instead of keeping an obsolete quote or action up.
        const rows = rowsFor(root) ?? [];
        if (sameRows(rows, previous)) return;
        previous = rows;
        publish(rows);
      });
    };
    root.invalidate();
    return () => {
      root.invalidate = () => {};
      if (frame !== undefined) cancelAnimationFrame(frame);
      publish([]);
    };
  }, [root, publish]);
  return (
    <View
      {...props}
      onLayout={event => {
        root.frame = event.nativeEvent.layout;
        onOrigin(root.frame.y);
        root.invalidate();
      }}>
      <Parent.Provider value={root}>{children}</Parent.Provider>
    </View>
  );
};

const useNode = (shape?: SwapShape, z = 0) => {
  const parent = useContext(Parent);
  const node = useMemo<Node>(
    () => ({
      children: new Set(),
      z: 0,
      invalidate: () => parent?.invalidate(),
    }),
    [parent],
  );
  useLayoutEffect(() => {
    parent?.children.add(node);
    node.invalidate();
    return () => {
      parent?.children.delete(node);
      node.invalidate();
    };
  }, [parent, node]);
  useLayoutEffect(() => {
    if (node.z === z && shallowEqual(node.shape, shape)) return;
    node.shape = shape;
    node.z = z;
    node.invalidate();
  }, [node, shape, z]);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      node.frame = event.nativeEvent.layout;
      node.invalidate();
    },
    [node],
  );
  return {node, onLayout};
};

const box = (style: TextStyle = {}): SwapShape | undefined => {
  if (!style.backgroundColor && !style.borderBottomWidth && !style.borderWidth)
    return;
  return {
    kind: 'box',
    fill: style.backgroundColor?.toString(),
    radius: Number(style.borderRadius ?? 0),
    border: style.borderColor?.toString(),
    stroke: Number(style.borderWidth ?? 0),
    divider: style.borderBottomColor?.toString(),
    opacity: Number(style.opacity ?? 1),
  };
};

export const SwapView = ({children, ...props}: ViewProps) => {
  const style = StyleSheet.flatten(props.style);
  const {node, onLayout} = useNode(box(style), style?.zIndex);
  return (
    <View
      {...props}
      onLayout={event => {
        onLayout(event);
        props.onLayout?.(event);
      }}>
      <Parent.Provider value={node}>{children}</Parent.Provider>
    </View>
  );
};

export const SwapTouch = ({
  children,
  flip,
  ...props
}: React.ComponentProps<typeof TouchableOpacity> & {flip?: boolean}) => {
  const style = StyleSheet.flatten(props.style);
  const {node, onLayout} = useNode(
    flip ? {kind: 'flip'} : box(style),
    style?.zIndex,
  );
  return (
    <TouchableOpacity {...props} onLayout={onLayout}>
      <Parent.Provider value={node}>{children}</Parent.Provider>
    </TouchableOpacity>
  );
};

const label = (
  text: string,
  style: TextStyle,
  limit?: number | null,
  single = false,
  middle = false,
): SwapShape => ({
  kind: 'text',
  text,
  size:
    Number(style.fontSize ?? 14) *
    Math.min(PixelRatio.getFontScale(), limit || Infinity),
  weight: Number(style.fontWeight) || 400,
  color: style.color?.toString() ?? '#2E2E2E',
  right: style.textAlign === 'right',
  single,
  middle,
  lineHeight: style.lineHeight,
});

export const SwapText = (props: React.ComponentProps<typeof Text>) => {
  const text = React.Children.toArray(props.children).join('');
  const {onLayout} = useNode(
    label(
      text,
      StyleSheet.flatten(props.style),
      props.maxFontSizeMultiplier,
      props.numberOfLines === 1,
      props.ellipsizeMode === 'middle',
    ),
  );
  return <Text {...props} onLayout={onLayout} />;
};

export const SwapInput = (props: React.ComponentProps<typeof TextInput>) => {
  const style = StyleSheet.flatten(props.style);
  const {onLayout} = useNode(
    label(
      props.value || props.placeholder || '',
      {
        ...style,
        color: props.value
          ? style.color
          : (props.placeholderTextColor ?? undefined),
      },
      props.maxFontSizeMultiplier,
      true,
    ),
  );
  return <TextInput {...props} onLayout={onLayout} />;
};

export const SwapImage = (props: React.ComponentProps<typeof Image>) => {
  const style = StyleSheet.flatten(props.style);
  const transform = style?.transform;
  const rotation = Array.isArray(transform)
    ? transform.find(t => 'rotate' in t)?.rotate
    : undefined;
  const {onLayout} = useNode({
    kind: 'image',
    source: String(props.source),
    tint: style?.tintColor?.toString(),
    angle: parseFloat(rotation ?? '0'),
  });
  return <Image {...props} onLayout={onLayout} />;
};

export const SwapAction = (
  props: React.ComponentProps<typeof BlueButtonV2>,
) => {
  const {onLayout} = useNode({
    kind: 'action',
    disabled: props.disabled,
    text: props.textValue ?? '',
  });
  return (
    <View onLayout={onLayout}>
      <BlueButtonV2 {...props} />
    </View>
  );
};
