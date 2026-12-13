import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import { useForm } from '@tanstack/react-form';
import { useMutation } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { z } from 'zod';
import { replacementMetadataChoiceSchema } from '@cove/core';
import type {
  ReplacementMetadataChoice,
  ReplacementReview,
  ZenSyncClient,
} from '@cove/core';
import { Button } from '../../components/ui/button';
import { RadioGroup } from '../../components/ui/radio-group';
import { Text } from '../../components/ui/text';
import { useAudioEngine } from '../../platform/audio';
import { usePlaybackActions } from '../playback/playback-provider';

const options = [
  { value: 'original', label: 'Keep original metadata' },
  { value: 'downloaded', label: 'Use downloaded metadata' },
] as const;
const fields = [
  ['title', 'Title'],
  ['artist', 'Artist'],
  ['album', 'Album'],
  ['albumArtist', 'Album artist'],
  ['track', 'Track number'],
  ['disc', 'Disc number'],
  ['date', 'Release date'],
  ['artwork', 'Embedded artwork'],
] as const;
type ReviewResult = Awaited<ReturnType<ZenSyncClient['songReplacement']>>;

function metadataValue(value: string | boolean) {
  if (typeof value === 'boolean') return value ? 'Present' : 'Missing';
  return value || 'Missing';
}

export function ReplacementReviewScreen({
  id,
  review,
  providers,
  onApproved,
  onDiscarded,
}: {
  id: string;
  review: ReplacementReview;
  providers: ZenSyncClient;
  onApproved: (result: ReviewResult) => void;
  onDiscarded: (result: ReviewResult) => Promise<void>;
}) {
  const { engine, status } = useAudioEngine();
  const { pause } = usePlaybackActions();
  const version = useRef(0);
  const [preparing, setPreparing] = useState(false);
  const [auditioned, setAuditioned] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const stop = useCallback(() => {
    ++version.current;
    engine.stop();
    setPreparing(false);
  }, [engine]);
  useFocusEffect(useCallback(() => stop, [stop]));
  useEffect(() => {
    if (!preparing && status.loaded && status.playing) setAuditioned(true);
  }, [preparing, status.loaded, status.playing]);

  const resolve = useMutation({
    networkMode: 'always',
    mutationFn: async (choice: ReplacementMetadataChoice | 'discard') => {
      if (choice === 'discard') {
        await onDiscarded(
          await providers.discardReplacementReview(id, review.checksum),
        );
      } else {
        onApproved(
          await providers.approveReplacementReview(id, review.checksum, choice),
        );
      }
    },
  });
  usePreventRemove(resolve.isPending, () => undefined);
  const form = useForm({
    defaultValues: { metadata: 'original' as ReplacementMetadataChoice },
    validators: {
      onSubmit: z.object({ metadata: replacementMetadataChoiceSchema }),
    },
    onSubmit: ({ value }) => {
      if (!auditioned || resolve.isPending) return;
      stop();
      resolve.mutate(value.metadata);
    },
  });

  async function togglePreview() {
    setPreviewError(false);
    const current = version.current;
    try {
      if (status.loaded && !status.finished && !status.failed) {
        if (status.playing) {
          engine.pause();
        } else {
          pause();
          engine.play();
        }
        return;
      }
      setPreparing(true);
      engine.stop();
      pause();
      await engine.prepare();
      if (version.current !== current) return;
      engine.load(
        [
          {
            ...providers.replacementReviewAudio(id, review.checksum),
            title: review.downloaded.title,
          },
        ],
        0,
      );
      engine.play();
    } catch {
      if (version.current === current) setPreviewError(true);
    } finally {
      if (version.current === current) setPreparing(false);
    }
  }

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-5 py-4">
        <Text variant="heading">Review replacement</Text>
        <Text>
          {`The provider listed the artist as ${review.selectedArtist || 'unknown'}. The downloaded file has a different artist tag. Play it here to confirm the recording, then choose which metadata to keep.`}
        </Text>
        <Button
          variant="secondary"
          loading={preparing || (!status.loaded && status.buffering)}
          disabled={resolve.isPending}
          onPress={() => void togglePreview()}
        >
          {status.playing ? 'Pause preview' : 'Play downloaded recording'}
        </Button>
        {(previewError || status.failed) && (
          <Text accessibilityRole="alert">
            Could not play the downloaded recording. Try again or choose another
            recording.
          </Text>
        )}
        <View className="overflow-hidden rounded-xl border border-line">
          <View className="flex-row gap-4 bg-surface px-4 py-3">
            <Text variant="label" className="flex-1">
              Original file
            </Text>
            <Text variant="label" className="flex-1">
              Downloaded file
            </Text>
          </View>
          {fields.map(([name, label]) => {
            const original = metadataValue(review.original[name]);
            const downloaded = metadataValue(review.downloaded[name]);
            return (
              <View key={name} className="gap-1 border-t border-line px-4 py-2">
                <Text variant="caption">{label}</Text>
                <View className="flex-row gap-4">
                  <Text
                    className="flex-1"
                    accessibilityLabel={`Original ${label}, ${original}`}
                  >
                    {original}
                  </Text>
                  <Text
                    className="flex-1"
                    accessibilityLabel={`Downloaded ${label}, ${downloaded}`}
                  >
                    {downloaded}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
        <form.Field name="metadata">
          {(field) => (
            <RadioGroup
              label="Metadata to keep"
              options={options}
              selected={field.state.value}
              disabled={resolve.isPending}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
        {resolve.error && (
          <Text accessibilityRole="alert">{resolve.error.message}</Text>
        )}
        <Button
          disabled={!auditioned || resolve.isPending}
          loading={resolve.isPending && resolve.variables !== 'discard'}
          onPress={() => void form.handleSubmit()}
        >
          Use this recording
        </Button>
        <Button
          variant="ghost"
          disabled={resolve.isPending}
          loading={resolve.isPending && resolve.variables === 'discard'}
          onPress={() => {
            stop();
            resolve.mutate('discard');
          }}
        >
          Choose another recording
        </Button>
      </ScrollView>
    </SafeAreaView>
  );
}
