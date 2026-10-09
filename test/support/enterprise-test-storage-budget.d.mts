export declare const enterpriseDiskLimits: {
  readonly maxFixtures: 8
  readonly minFreeBytes: number
  readonly maxFixtureBytes: number
  readonly maxTotalBytes: number
}
export declare function enterpriseTestStorageBytes(root?: string): Promise<number>
export declare function assertEnterpriseTestStorageBudget(
  root?: string,
  additionalBytes?: number,
  maxBytes?: number,
): Promise<{ root: string; logicalBytes: number; maxTotalBytes: number; additionalBytes: number }>
