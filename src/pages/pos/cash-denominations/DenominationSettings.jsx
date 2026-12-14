import { useEffect, useRef, useState } from "react";
import { PrimaryButton, SecondaryButton } from "../../../components/Buttons";
import { ApiError } from "../../../api/http";
import {
  ConfigBadge, ConfigField, ConfigFooter, ConfigHeader, ConfigSwitch,
  DenominationRow, SettingInput,
  newRecordId, normalized, serverTaxClassId, useConfigEditor, useConfigState, usePosSettings, useSaveAction, validMoney,
} from "../shared";
import {
    getPosCashDenominations,
    createPosCashDenominations,
    updatePosCashDenominations,
} from "./api";
import { copyStoreMediaToPosImages, isStoredPosImage, normalizeStorePosImageFile, storedPosImagePath, uploadStorePosImage } from "../storePosConfiguration";

function displayImage(item) {
    const candidates = [item?.image, item?.imageUrl, item?.image_url, item?.imageData, item?.image_data];
    return candidates.find((value) => typeof value === "string" && value) || "";
}

function denominationRows(items) {
    return (items || []).map((item) => ({
        id: item.id,
        amount: String(item.amount),
        image: displayImage(item),
        imageName: item.imageName,
        file: null,
    }));
}

export function DenominationSettings() {
    const settings = usePosSettings();
    const savedId = useRef(null);
    /* ---------------------------------------------------------
       EMPTY LISTS
    --------------------------------------------------------- */

    const [cashDenominations, setCashDenominations] =
        useConfigState("cashDenominations", []);

    const [coinDenominations, setCoinDenominations] =
        useConfigState("coinDenominations", []);
    const [unavailableImages, setUnavailableImages] = useState({ cash: new Set(), coin: new Set() });

    const markImageAvailable = (section, index) => setUnavailableImages((current) => {
        if (!current[section].has(index)) return current;
        const next = new Set(current[section]);
        next.delete(index);
        return { ...current, [section]: next };
    });
    const markImageUnavailable = (section, index) => setUnavailableImages((current) => {
        if (current[section].has(index)) return current;
        const next = new Set(current[section]);
        next.add(index);
        return { ...current, [section]: next };
    });

    const applyDenominations = (record) => {
        savedId.current = record.id;
        setUnavailableImages({ cash: new Set(), coin: new Set() });
        setCashDenominations(denominationRows(record.cashDenominations));
        setCoinDenominations(denominationRows(record.coinDenominations));
        settings.session.baseline = { ...settings.session.draft };
    };

    useEffect(() => {
        if (!settings.storeId) return undefined;
        let active = true;
        getPosCashDenominations(settings.storeId)
            .then((record) => {
                if (active && record?.id) applyDenominations(record);
            })
            .catch((error) => {
                if (error instanceof ApiError && error.status === 404) return;
                if (active) alert(error?.message || "Unable to load cash denominations.");
            });
        return () => { active = false; };
    }, [settings.storeId]);

    

    

    /* ---------------------------------------------------------
       ADD CASH / COIN / SAFE DROP
    --------------------------------------------------------- */

    const addDenomination = (setter) => {
        setter((items) => [
            ...items,
            {
                amount: "",
                image: "",
                imageName: "",
                file: null,
            },
        ]);
    };

    /* ---------------------------------------------------------
       ADD TUBE
    --------------------------------------------------------- */

    

    /* ---------------------------------------------------------
       UPDATE AMOUNT
    --------------------------------------------------------- */

    const updateDenominationAmount = (
        setter,
        index,
        value
    ) => {
        setter((items) =>
            items.map((item, itemIndex) =>
                itemIndex === index
                    ? {
                          ...item,
                          amount: value,
                      }
                    : item
            )
        );
    };

    /* ---------------------------------------------------------
       UPDATE IMAGE
    --------------------------------------------------------- */

    const updateDenominationImage = (
        setter,
        index,
        imageData
    ) => {
        setter((items) =>
            items.map((item, itemIndex) =>
                itemIndex === index
                    ? {
                          ...item,
                          ...imageData,
                      }
                    : item
            )
        );
    };

    /* ---------------------------------------------------------
       REMOVE
    --------------------------------------------------------- */

    const removeDenomination = (
        setter,
        index
    ) => {
        setter((items) =>
            items.filter(
                (_, itemIndex) =>
                    itemIndex !== index
            )
        );
    };

    /* ---------------------------------------------------------
       UPDATE TUBE
    --------------------------------------------------------- */

    

    /* ---------------------------------------------------------
       SAVE
    --------------------------------------------------------- */

    const saveDenominations = useSaveAction(async () => {
        if (!settings.storeId) {
            alert("Open Cash Denominations from a store before saving.");
            return;
        }

        const allDenominations = [...cashDenominations, ...coinDenominations];

        const invalidAmount =
            allDenominations.some(
                (item) => !Number.isFinite(Number(item.amount)) || Number(item.amount) <= 0
            );

        const invalidImage =
            allDenominations.some(
                (item) => !item.image && !item.file
            );

        if (invalidAmount) {
            alert(
                "Please enter the amount for all denominations."
            );
            return;
        }

        if (invalidImage) {
            alert(
                "Please select an image for all denominations."
            );
            return;
        }
        if (unavailableImages.cash.size || unavailableImages.coin.size) {
            alert("Some denomination images are unavailable in this store. Use Change Image to select and upload a replacement for each unavailable image before saving.");
            return;
        }

        const toItem = async (item) => {
            let image = storedPosImagePath(item.image);
            let imageName = item.imageName || "denomination";
            if (item.file) {
                const normalizedFile = normalizeStorePosImageFile(item.file);
                const uploaded = await uploadStorePosImage(settings.storeId, normalizedFile, settings.merchantId);
                image = storedPosImagePath(uploaded.path);
                imageName = uploaded.imageName || imageName;
            } else if (item.mediaSource) {
                const uploaded = await copyStoreMediaToPosImages(settings.storeId, item.mediaSource, settings.merchantId);
                image = storedPosImagePath(uploaded.path);
                imageName = uploaded.imageName || imageName;
            }
            if (typeof image !== "string" || (!isStoredPosImage(image) && !image.startsWith("data:image/"))) {
                throw new Error("Please select a PNG, JPG, or WEBP image for every denomination.");
            }
            return {
                ...(typeof item.id === "string" && serverTaxClassId.test(item.id) ? { id: item.id } : {}),
                amount: Number(item.amount),
                imageName,
                image,
            };
        };

        const payload = {
            cashDenominations: await Promise.all(cashDenominations.map(toItem)),
            coinDenominations: await Promise.all(coinDenominations.map(toItem)),
        };
        const record = savedId.current
            ? await updatePosCashDenominations(settings.storeId, payload)
            : await createPosCashDenominations(settings.storeId, payload);
        applyDenominations(record);
        return true;
    });

    return (
        <div className="pos-panel opening-denominations-panel denomination-split-panel cash-settings-panel">
            {/* =================================================
                HEADER
            ================================================= */}

            <ConfigHeader />

            {/* =================================================
                GENERAL SETTINGS
            ================================================= */}

            

            <div className="denomination-config-grid">
                <>
                {/* =================================================
                    CASH
                ================================================= */}

                <div className="denomination-section">
                    <div className="denomination-heading">
                        <div>
                            <h3>
                                Manage Cash Denominations
                            </h3>

                            <p>
                                Configure available cash
                                denominations.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="pos-add-button"
                            onClick={() =>
                                addDenomination(
                                    setCashDenominations
                                )
                            }
                        >
                            <i className="bi bi-plus-lg" />
                            Add Denomination
                        </button>
                    </div>

                    {cashDenominations.length === 0 ? (
                        <div className="settings-empty-state">
                            <i className="bi bi-cash-stack" />

                            <p>
                                No cash denominations added
                                yet.
                            </p>

                            <span>
                                Click "Add Denomination" to
                                add a denomination.
                            </span>
                        </div>
                    ) : (
                        <div className="denomination-list">
                            {cashDenominations.map(
                                (item, index) => (
                                    <DenominationRow
                                        key={index}
                                        item={item}
                                        index={index}
                                        onAmountChange={(
                                            rowIndex,
                                            value
                                        ) =>
                                            updateDenominationAmount(
                                                setCashDenominations,
                                                rowIndex,
                                                value
                                            )
                                        }
                                        onImageChange={(
                                            rowIndex,
                                            imageData
                                        ) =>
                                            (updateDenominationImage(setCashDenominations, rowIndex, imageData), markImageAvailable("cash", rowIndex))
                                        }
                                        onImageError={(rowIndex) => markImageUnavailable("cash", rowIndex)}
                                        onImageLoad={(rowIndex) => markImageAvailable("cash", rowIndex)}
                                        onRemove={(rowIndex) =>
                                            removeDenomination(
                                                setCashDenominations,
                                                rowIndex
                                            )
                                        }
                                    />
                                )
                            )}
                        </div>
                    )}
                </div>

                {/* =================================================
                    COINS
                ================================================= */}

                <div className="denomination-section">
                    <div className="denomination-heading">
                        <div>
                            <h3>
                                Manage Coin Denominations
                            </h3>

                            <p>
                                Configure available coin
                                denominations.
                            </p>
                        </div>

                        <button
                            type="button"
                            className="pos-add-button"
                            onClick={() =>
                                addDenomination(
                                    setCoinDenominations
                                )
                            }
                        >
                            <i className="bi bi-plus-lg" />
                            Add Denomination
                        </button>
                    </div>

                    {coinDenominations.length === 0 ? (
                        <div className="settings-empty-state">
                            <i className="bi bi-coin" />

                            <p>
                                No coin denominations added
                                yet.
                            </p>

                            <span>
                                Click "Add Denomination" to
                                add a denomination.
                            </span>
                        </div>
                    ) : (
                        <div className="denomination-list">
                            {coinDenominations.map(
                                (item, index) => (
                                    <DenominationRow
                                        key={index}
                                        item={item}
                                        index={index}
                                        onAmountChange={(
                                            rowIndex,
                                            value
                                        ) =>
                                            updateDenominationAmount(
                                                setCoinDenominations,
                                                rowIndex,
                                                value
                                            )
                                        }
                                        onImageChange={(
                                            rowIndex,
                                            imageData
                                        ) =>
                                            (updateDenominationImage(setCoinDenominations, rowIndex, imageData), markImageAvailable("coin", rowIndex))
                                        }
                                        onImageError={(rowIndex) => markImageUnavailable("coin", rowIndex)}
                                        onImageLoad={(rowIndex) => markImageAvailable("coin", rowIndex)}
                                        onRemove={(rowIndex) =>
                                            removeDenomination(
                                                setCoinDenominations,
                                                rowIndex
                                            )
                                        }
                                    />
                                )
                            )}
                        </div>
                    )}
                </div>


                    </>
            </div>

            {/* =================================================
                SAVE
            ================================================= */}

            <div className="settings-actions pos-form-actions">
                <SecondaryButton onClick={() => settings.requestLeave(null)}>Cancel</SecondaryButton>
<PrimaryButton
                    onClick={saveDenominations}
                >
                    {"Save Changes"}
                </PrimaryButton>
            </div>
        </div>
    );
}
