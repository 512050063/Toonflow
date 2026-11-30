/// <reference path="./types.d.ts" />

export type Provider = ProviderDefinition;
export type ProviderPrice = NonNullable<Awaited<ReturnType<NonNullable<Provider["getPrice"]>>>>;
export type ProviderPriceRequest = Parameters<NonNullable<Provider["getPrice"]>>[0];
export type ProviderPriceReference = NonNullable<ProviderPriceRequest["images"]>[number];
export type ProviderBalance = Awaited<ReturnType<NonNullable<Provider["getBalance"]>>>;
export type ProviderTools = ProviderContext["tool"];
export type ProviderContextType<TConfig = Record<string, unknown>> = ProviderContext<TConfig>;
export type ProviderTaskData = Parameters<NonNullable<ProviderContext["saveTaskData"]>>[0];
export type AudioConvertOptions = Parameters<ProviderTools["audio"]["convert"]>[1];
export type MediaAsset = MediaInput & { mediaType: "image" | "video" | "audio" };
export type ProviderMediaProtocolTools = ProviderContext["tool"]["mediaProtocol"];
export type ProviderBillingEstimate = ReturnType<ProviderMediaProtocolTools["estimatePrice"]>[number];
export type ProviderWaitTaskOptions = Parameters<ProviderMediaProtocolTools["waitTask"]>[1];
export type ProviderPriceEstimateOptions = Parameters<ProviderMediaProtocolTools["estimatePrice"]>[0];
export type ProviderBalanceReadOptions = Parameters<ProviderMediaProtocolTools["readBalance"]>[1];
export type { FfmpegFactory, FfmpegCommand } from "@toonflow/ffmpeg/types";
