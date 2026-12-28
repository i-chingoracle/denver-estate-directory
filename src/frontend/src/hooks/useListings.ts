import { createActor } from "@/backend";
import { queryKeys } from "@/lib/queryClient";
import type { ListingId, ListingInput, ListingView } from "@/types/listing";
import { useActor } from "@caffeineai/core-infrastructure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** Public directory: every listing, newest first. Anonymous callers allowed. */
export function useListings() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<ListingView[]>({
    queryKey: queryKeys.listings,
    queryFn: async () => {
      if (!actor) return [];
      return actor.listListings();
    },
    enabled: !!actor && !isFetching,
  });
}

/** Public directory: a single listing by id. */
export function useListing(id: ListingId | null) {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<ListingView | null>({
    queryKey: queryKeys.listing(id ?? 0n),
    queryFn: async () => {
      if (!actor || id === null) return null;
      return actor.getListing(id);
    },
    enabled: !!actor && !isFetching && id !== null,
  });
}

/** Whether the signed-in caller is the site owner. */
export function useIsCallerAdmin() {
  const { actor, isFetching } = useActor(createActor);
  return useQuery<boolean>({
    queryKey: queryKeys.callerAdmin,
    queryFn: async () => {
      if (!actor) return false;
      return actor.isCallerAdmin();
    },
    enabled: !!actor && !isFetching,
    retry: false,
  });
}

/** Admin only: create a listing. */
export function useCreateListing() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ListingInput) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.createListing(input);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.listings });
    },
  });
}

/** Admin only: edit an existing listing. */
export function useUpdateListing() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: { id: ListingId; input: ListingInput }) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.updateListing(id, input);
    },
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.listings });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.listing(variables.id),
      });
    },
  });
}

/** Admin only: delete a listing. */
export function useDeleteListing() {
  const { actor } = useActor(createActor);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: ListingId) => {
      if (!actor) throw new Error("Backend is not ready");
      return actor.deleteListing(id);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.listings });
    },
  });
}
