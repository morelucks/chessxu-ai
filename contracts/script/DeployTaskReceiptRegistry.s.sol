// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {TaskReceiptRegistry} from "../src/TaskReceiptRegistry.sol";
import {Vm} from "../test/utils/Vm.sol";

/// @notice Deploys TaskReceiptRegistry to HSK Chain (Testnet 133, Mainnet 177, or local Anvil).
/// @dev Usage:
///      DEPLOYER_PRIVATE_KEY=0x... INITIAL_ATTESTER=0x... \
///      forge script script/DeployTaskReceiptRegistry.s.sol:DeployTaskReceiptRegistry \
///        --rpc-url https://testnet.hsk.xyz --broadcast
contract DeployTaskReceiptRegistry {
    Vm internal constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    function run() external returns (TaskReceiptRegistry registry) {
        uint256 deployerKey = vm.envOr("DEPLOYER_PRIVATE_KEY", uint256(0));
        address initialAttester = vm.envOr("INITIAL_ATTESTER", address(0));

        if (deployerKey != 0) {
            vm.startBroadcast(deployerKey);
        } else {
            vm.startBroadcast();
        }

        registry = new TaskReceiptRegistry(initialAttester);
        vm.stopBroadcast();
    }
}
