import { Loading, Notice } from './screen';

type Pagination = {
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  error: Error | null;
  fetchNextPage: (options: { cancelRefetch: boolean }) => Promise<unknown>;
};

export function fetchMore(page?: Pagination, retry = false) {
  if (
    page?.hasNextPage &&
    !page.isFetching &&
    (retry || !page.isFetchNextPageError)
  )
    void page.fetchNextPage({ cancelRefetch: false });
}

export function PaginationFooter({
  page,
  errorTitle,
}: {
  page?: Pagination;
  errorTitle: string;
}) {
  if (page?.isFetchingNextPage) return <Loading />;
  if (page?.isFetchNextPageError)
    return (
      <Notice
        title={errorTitle}
        message={page.error?.message}
        retry={() => fetchMore(page, true)}
      />
    );
  return null;
}
