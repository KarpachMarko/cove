export type CarMediaItem = {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  browsable: boolean;
};

export type CarMediaRequest = { requestId: string; parentId: string };

export type CarMediaModule = {
  setCarMediaReady(ready: boolean): void;
  notifyCarQueueChanged(count: number): void;
  resolveCarBrowse(requestId: string, items: CarMediaItem[] | null): void;
  addListener(
    event: 'carBrowse',
    listener: (request: CarMediaRequest) => void,
  ): { remove(): void };
  addListener(
    event: 'carPlay',
    listener: (request: { mediaId: string }) => void,
  ): { remove(): void };
};
