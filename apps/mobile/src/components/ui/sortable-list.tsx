import type { ComponentRef } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  AppState,
  FlatList,
  PanResponder,
  View,
  findNodeHandle,
} from 'react-native';
import type { FlatListProps } from 'react-native';
import { rowAtDragOffset } from './sortable-list-layout';
import type { DropTarget } from './sortable-list-layout';

type DragItem<T> = {
  item: T;
  index: number;
  data: readonly T[];
  fingerY: number;
  distance: number;
  offset: number;
  active: boolean;
};

export type SortableRow<T> = {
  item: T;
  index: number;
  dragHandleRef: (handle: ComponentRef<typeof View> | null) => void;
};

type SortableListProps<T> = Pick<
  FlatListProps<T>,
  'ListEmptyComponent' | 'ListFooterComponent' | 'initialScrollIndex'
> & {
  data: readonly T[];
  header?: ReactNode;
  rowHeight: number;
  keyExtractor: (item: T) => string;
  renderItem: (row: SortableRow<T>) => ReactNode;
  renderPreview: (item: T) => ReactNode;
  getDropTarget: (from: number, over: number) => DropTarget | undefined;
  onDrop: (from: number, to: number) => void;
};

const edgeSize = 64;
const maxScrollPerFrame = 18;

export function SortableList<T>({
  data,
  header,
  rowHeight,
  keyExtractor,
  renderItem,
  renderPreview,
  getDropTarget,
  onDrop,
  ...listProps
}: SortableListProps<T>) {
  const list = useRef<FlatList<T>>(null);
  const handles = useRef(new Map<number, number>());
  const drag = useRef<DragItem<T> | undefined>(undefined);
  const scrollOffset = useRef(0);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const frame = useRef<number | undefined>(undefined);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [locked, setLocked] = useState(false);
  const [preview, setPreview] = useState<DragItem<T>>();
  const [previewY] = useState(() => new Animated.Value(0));
  const [lineY] = useState(() => new Animated.Value(-8));

  const finish = useCallback(() => {
    drag.current = undefined;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    setPreview(undefined);
    setLocked(false);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') finish();
    });
    return () => {
      subscription.remove();
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    };
  }, [finish]);
  useEffect(() => {
    if (drag.current && drag.current.data !== data) finish();
  }, [data, finish]);

  const activeIndex = preview?.index;
  const renderCell = useCallback<NonNullable<FlatListProps<T>['renderItem']>>(
    ({ item, index }) => {
      let tag: number | null = null;
      return (
        <View
          style={{
            height: rowHeight,
            opacity: index === activeIndex ? 0.4 : 1,
          }}
        >
          {renderItem({
            item,
            index,
            dragHandleRef: (handle) => {
              if (tag !== null) handles.current.delete(tag);
              tag = handle ? (findNodeHandle(handle) ?? null) : null;
              if (tag !== null) handles.current.set(tag, index);
            },
          })}
        </View>
      );
    },
    [activeIndex, renderItem, rowHeight],
  );

  const gesture = useMemo(() => {
    function getTarget(item: DragItem<T>) {
      const distance = item.distance + scrollOffset.current - item.offset;
      return getDropTarget(
        item.index,
        rowAtDragOffset(item.index, distance, rowHeight),
      );
    }

    function position(item: DragItem<T>) {
      const top =
        headerHeight + item.index * rowHeight - item.offset + item.distance;
      previewY.setValue(top);
      const target = getTarget(item);
      const targetY = target
        ? headerHeight + target.line * rowHeight - scrollOffset.current
        : -8;
      lineY.setValue(targetY);
      return top + rowHeight / 2;
    }

    function autoScroll() {
      frame.current = undefined;
      const item = drag.current;
      if (!item?.active || item.data !== data) return;
      const center = position(item);
      const edge = Math.min(edgeSize, viewportHeight.current / 3);
      if (!edge) return;
      const fromBottom = viewportHeight.current - center;
      const speed =
        center < edge
          ? -Math.min(1, (edge - center) / edge)
          : fromBottom < edge
            ? Math.min(1, (edge - fromBottom) / edge)
            : 0;
      if (!speed) return;
      const limit = Math.max(0, contentHeight.current - viewportHeight.current);
      const offset = Math.max(
        0,
        Math.min(limit, scrollOffset.current + speed * maxScrollPerFrame),
      );
      if (offset === scrollOffset.current) return;
      scrollOffset.current = offset;
      list.current?.scrollToOffset({ offset, animated: false });
      position(item);
      frame.current = requestAnimationFrame(autoScroll);
    }

    return PanResponder.create({
      // Capture on touch-down so native scrolling cannot win a quick swipe on a grip.
      onStartShouldSetPanResponderCapture: ({ nativeEvent }) => {
        if (drag.current || nativeEvent.touches.length !== 1) return false;
        const tag = nativeEvent.target;
        const index = tag === undefined ? undefined : handles.current.get(tag);
        if (index === undefined) return false;
        const item = data[index];
        if (item === undefined) return false;
        drag.current = {
          item,
          index,
          data,
          fingerY: nativeEvent.pageY,
          distance: 0,
          offset: scrollOffset.current,
          active: false,
        };
        return true;
      },
      onPanResponderGrant: () => setLocked(true),
      onPanResponderMove: ({ nativeEvent }) => {
        const item = drag.current;
        if (!item || item.data !== data || nativeEvent.touches.length !== 1) {
          finish();
          return;
        }
        item.distance = nativeEvent.pageY - item.fingerY;
        if (!item.active) {
          if (Math.abs(item.distance) < 5) return;
          item.active = true;
          setPreview(item);
        }
        position(item);
        if (frame.current === undefined)
          frame.current = requestAnimationFrame(autoScroll);
      },
      onPanResponderRelease: ({ nativeEvent }) => {
        const item = drag.current;
        if (!item || item.data !== data) return finish();
        item.distance = nativeEvent.pageY - item.fingerY;
        const target =
          Math.abs(item.distance) < 5 ? undefined : getTarget(item);
        finish();
        if (target) onDrop(item.index, target.index);
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderTerminate: finish,
    });
  }, [
    data,
    finish,
    getDropTarget,
    headerHeight,
    lineY,
    onDrop,
    previewY,
    rowHeight,
  ]);

  const getItemLayout = useCallback<
    NonNullable<FlatListProps<T>['getItemLayout']>
  >(
    (_, index) => ({
      length: rowHeight,
      offset: headerHeight + index * rowHeight,
      index,
    }),
    [headerHeight, rowHeight],
  );

  const handleScroll = useCallback<NonNullable<FlatListProps<T>['onScroll']>>(
    ({ nativeEvent }) => {
      if (frame.current === undefined)
        scrollOffset.current = nativeEvent.contentOffset.y;
    },
    [],
  );
  const handleContentSize = useCallback((_: number, height: number) => {
    contentHeight.current = height;
  }, []);
  const listHeader = useMemo(
    () =>
      header ? (
        <View
          onLayout={({ nativeEvent }) =>
            setHeaderHeight(nativeEvent.layout.height)
          }
        >
          {header}
        </View>
      ) : undefined,
    [header, setHeaderHeight],
  );

  return (
    <View
      className="flex-1 overflow-hidden"
      onLayout={({ nativeEvent }) => {
        viewportHeight.current = nativeEvent.layout.height;
      }}
      {...gesture.panHandlers}
    >
      <FlatList
        {...listProps}
        ref={list}
        data={data}
        keyExtractor={keyExtractor}
        getItemLayout={header && !headerHeight ? undefined : getItemLayout}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        scrollEnabled={!locked}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onContentSizeChange={handleContentSize}
        ListHeaderComponent={listHeader}
        renderItem={renderCell}
      />
      {preview && (
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="absolute inset-0"
        >
          <Animated.View
            className="absolute inset-x-0 top-0 opacity-95"
            style={{ height: rowHeight, transform: [{ translateY: previewY }] }}
          >
            {renderPreview(preview.item)}
          </Animated.View>
          <Animated.View
            className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-primary"
            style={{ transform: [{ translateY: lineY }] }}
          />
        </View>
      )}
    </View>
  );
}
